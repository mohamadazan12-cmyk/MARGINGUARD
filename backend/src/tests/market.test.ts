import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { FoodPriceAdapter } from '../adapters/foodPriceAdapter.js';

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

describe('Market API Integration (F04, T15, T16, T44)', () => {
  it('returns exact commodity ID and exact region, never picking array index 0 (T15)', async () => {
    const mockFetch = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('/harga/terbaru')) {
        return jsonResponse({
          sumber: 'PIHPS Bank Indonesia',
          tanggal_update: '2026-12-04T07:30:18Z',
          tanggal: '2026-12-04',
          data: [
            {
              komoditas: { id: 'com_10', nama: 'Telur Ayam Ras Segar', satuan: 'kg' },
              harga: [
                { wilayah: { level: 'provinsi', nama: 'Banten', provinsi: null }, harga: 28500 },
              ],
            },
            {
              komoditas: { id: 'com_7', nama: 'Daging Ayam Ras Segar', satuan: 'kg' },
              harga: [
                { wilayah: { level: 'kabupaten_kota', nama: 'Kota Cilegon', provinsi: 'Banten' }, harga: 39750 },
                { wilayah: { level: 'provinsi', nama: 'Banten', provinsi: null }, harga: 39900 },
                { wilayah: { level: 'kabupaten_kota', nama: 'Kota Tangerang', provinsi: 'Banten' }, harga: 42000 },
              ],
            },
          ],
        });
      }
      return jsonResponse({}, 404);
    });

    const adapter = new FoodPriceAdapter({
      baseUrl: 'https://harga-pangan.fly.dev',
      timeoutMs: 3000,
      fetchFn: mockFetch,
      nowFn: () => new Date('2026-12-05T06:00:00Z'),
    });
    const { app } = createApp({ foodPriceAdapter: adapter });

    const res = await request(app)
      .get('/api/market/latest')
      .query({ commodityId: 'com_7', regionKey: 'province:Banten' });

    expect(res.status).toBe(200);
    expect(res.body.data.commodityId).toBe('com_7');
    expect(res.body.data.regionName).toBe('Banten');
    expect(res.body.data.priceRp).toBe(39900);
    expect(res.body.meta.status).toBe('live_fresh');
  });

  it('rejects mismatched city (Tangerang Selatan) and returns explicit province fallback suggestion (T15)', async () => {
    const mockFetch = vi.fn(async () =>
      jsonResponse({
        sumber: 'PIHPS Bank Indonesia',
        tanggal_update: '2026-12-04T07:30:18Z',
        tanggal: '2026-12-04',
        data: [
          {
            komoditas: { id: 'com_7', nama: 'Daging Ayam Ras Segar', satuan: 'kg' },
            harga: [
              { wilayah: { level: 'kabupaten_kota', nama: 'Kota Tangerang', provinsi: 'Banten' }, harga: 42000 },
            ],
          },
        ],
      })
    );

    const adapter = new FoodPriceAdapter({
      baseUrl: 'https://harga-pangan.fly.dev',
      timeoutMs: 3000,
      fetchFn: mockFetch,
      nowFn: () => new Date('2026-12-05T06:00:00Z'),
    });
    const { app } = createApp({ foodPriceAdapter: adapter });

    const res = await request(app)
      .get('/api/market/latest')
      .query({ commodityId: 'com_7', regionKey: 'city:Banten:Tangerang Selatan' });

    expect(res.status).toBe(200);
    expect(res.body.data).toBeNull();
    expect(res.body.meta.status).toBe('unavailable');
    expect(res.body.meta.fallbackSuggestion).toEqual(
      expect.objectContaining({
        regionKey: 'province:Banten',
        regionName: 'Banten',
      })
    );
  });

  it('preserves last-valid cache as stale when upstream later fails with 429/500 (T16)', async () => {
    let callCount = 0;
    const mockFetch = vi.fn(async () => {
      callCount += 1;
      if (callCount === 1) {
        return jsonResponse({
          sumber: 'PIHPS Bank Indonesia',
          tanggal_update: '2026-12-04T07:30:18Z',
          tanggal: '2026-12-04',
          data: [
            {
              komoditas: { id: 'com_7', nama: 'Daging Ayam Ras Segar', satuan: 'kg' },
              harga: [
                { wilayah: { level: 'provinsi', nama: 'Banten', provinsi: null }, harga: 39900 },
              ],
            },
          ],
        });
      }
      return jsonResponse({ error: 'Too many requests' }, 429, { 'Retry-After': '1' });
    });

    const adapter = new FoodPriceAdapter({
      baseUrl: 'https://harga-pangan.fly.dev',
      timeoutMs: 3000,
      fetchFn: mockFetch,
      nowFn: () => new Date('2026-12-05T06:00:00Z'),
    });
    const { app } = createApp({ foodPriceAdapter: adapter });

    const first = await request(app)
      .get('/api/market/latest')
      .query({ commodityId: 'com_7', regionKey: 'province:Banten' });
    expect(first.status).toBe(200);
    expect(first.body.meta.status).toBe('live_fresh');

    // Force refresh while upstream returns 429 -> must return last-valid cache marked stale!
    const second = await request(app)
      .get('/api/market/latest')
      .query({ commodityId: 'com_7', regionKey: 'province:Banten', refresh: 'true' });
    expect(second.status).toBe(200);
    expect(second.body.data.priceRp).toBe(39900);
    expect(second.body.data.provenance).toBe('stale');
    expect(second.body.meta.status).toBe('stale');
  });

  it('quarantines conflicting duplicate dates and drops future dates in history (PRD 10.4, T16)', async () => {
    const mockFetch = vi.fn(async () =>
      jsonResponse({
        sumber: 'PIHPS Bank Indonesia',
        tanggal_update: '2026-12-04T07:30:18Z',
        data: [
          {
            komoditas: { id: 'com_7', nama: 'Daging Ayam Ras Segar', satuan: 'kg' },
            wilayah: { level: 'provinsi', nama: 'Banten', provinsi: null },
            riwayat: [
              { tanggal: '2026-12-02', harga: 38900 },
              { tanggal: '2026-12-03', harga: 39000 },
              { tanggal: '2026-12-03', harga: 41000 }, // conflicting duplicate!
              { tanggal: '2026-12-04', harga: 39900 },
              { tanggal: '2026-12-09', harga: 45000 }, // future date!
            ],
          },
        ],
      })
    );

    const adapter = new FoodPriceAdapter({
      baseUrl: 'https://harga-pangan.fly.dev',
      timeoutMs: 3000,
      fetchFn: mockFetch,
      nowFn: () => new Date('2026-12-05T06:00:00Z'),
    });
    const { app } = createApp({ foodPriceAdapter: adapter });

    const res = await request(app)
      .get('/api/market/history')
      .query({ commodityId: 'com_7', regionKey: 'province:Banten', days: 7 });

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.data.map((d: { observedDate: string }) => d.observedDate)).toEqual([
      '2026-12-02',
      '2026-12-04',
    ]);
    expect(res.body.meta.reason).toContain('2026-12-03');
  });

  it('rejects arbitrary URL or malformed commodityId query with HTTP 400 (T44)', async () => {
    const { app } = createApp();
    const res = await request(app)
      .get('/api/market/latest')
      .query({ commodityId: 'https://evil.example/steal', regionKey: 'province:Banten' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_QUERY');
  });

  it('handles upstream timeout (AbortError) cleanly with 503 unavailable when no cache exists and preserves oil kg unit', async () => {
    const timeoutFetch = vi.fn(async () => {
      const err = new Error('The operation was aborted');
      err.name = 'AbortError';
      throw err;
    });

    const timeoutAdapter = new FoodPriceAdapter({
      baseUrl: 'https://harga-pangan.fly.dev',
      timeoutMs: 1000,
      fetchFn: timeoutFetch,
      nowFn: () => new Date('2026-12-05T06:00:00Z'),
    });
    const { app: timeoutApp } = createApp({ foodPriceAdapter: timeoutAdapter });

    const timeoutRes = await request(timeoutApp)
      .get('/api/market/latest')
      .query({ commodityId: 'com_7', regionKey: 'province:Banten' });

    expect(timeoutRes.status).toBe(503);
    expect(timeoutRes.body.data).toBeNull();
    expect(timeoutRes.body.meta.status).toBe('unavailable');
    expect(timeoutRes.body.meta.reason).toContain('timeout');
    // Bounded single retry = max 2 calls
    expect(timeoutFetch).toHaveBeenCalledTimes(2);

    // Oil unit validation + in-memory cache hit returns cached_fresh without second upstream call
    const oilFetch = vi.fn(async () =>
      jsonResponse({
        sumber: 'PIHPS Bank Indonesia',
        tanggal_update: '2026-12-04T07:30:18Z',
        tanggal: '2026-12-04',
        data: [
          {
            komoditas: { id: 'com_17', nama: 'Minyak Goreng Curah', satuan: 'kg' },
            harga: [
              { wilayah: { level: 'provinsi', nama: 'Banten', provinsi: null }, harga: 17350 },
            ],
          },
        ],
      })
    );
    const oilAdapter = new FoodPriceAdapter({
      baseUrl: 'https://harga-pangan.fly.dev',
      timeoutMs: 2000,
      fetchFn: oilFetch,
      nowFn: () => new Date('2026-12-05T06:00:00Z'),
    });
    const { app: oilApp } = createApp({ foodPriceAdapter: oilAdapter });

    const first = await request(oilApp)
      .get('/api/market/latest')
      .query({ commodityId: 'com_17', regionKey: 'province:Banten' });
    expect(first.status).toBe(200);
    expect(first.body.data.unit).toBe('kg'); // NEVER fabricated as liter!
    expect(first.body.meta.status).toBe('live_fresh');

    const second = await request(oilApp)
      .get('/api/market/latest')
      .query({ commodityId: 'com_17', regionKey: 'province:Banten' });
    expect(second.status).toBe(200);
    expect(second.body.meta.status).toBe('cached_fresh');
    expect(oilFetch).toHaveBeenCalledTimes(1);
  });

  it('expands upstream lookback window for 7d/30d so working-day PIHPS series returns exact 7 & 30 real published days without fabricating weekend data', async () => {
    const requestedUrls: string[] = [];
    const buildSeries = (count: number) =>
      Array.from({ length: count }, (_, idx) => {
        const d = new Date(Date.UTC(2026, 9, 1 + idx));
        const iso = d.toISOString().slice(0, 10);
        return { tanggal: iso, harga: 38000 + idx * 100 };
      });

    const mockFetch = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      requestedUrls.push(url);
      const hariMatch = url.match(/hari=(\d+)/);
      const hari = hariMatch ? Number(hariMatch[1]) : 7;
      const count = hari === 14 ? 9 : hari === 50 ? 35 : 63;
      return jsonResponse({
        sumber: 'PIHPS Bank Indonesia',
        tanggal_update: '2026-12-04T07:30:18Z',
        data: [
          {
            komoditas: { id: 'com_7', nama: 'Daging Ayam Ras Segar', satuan: 'kg' },
            wilayah: { level: 'provinsi', nama: 'Banten', provinsi: null },
            riwayat: buildSeries(count),
          },
        ],
      });
    });

    const adapter = new FoodPriceAdapter({
      baseUrl: 'https://harga-pangan.fly.dev',
      timeoutMs: 3000,
      fetchFn: mockFetch,
      nowFn: () => new Date('2026-12-05T06:00:00Z'),
    });
    const { app } = createApp({ foodPriceAdapter: adapter });

    const r7 = await request(app)
      .get('/api/market/history')
      .query({ commodityId: 'com_7', regionKey: 'province:Banten', days: 7 });
    expect(r7.status).toBe(200);
    expect(r7.body.data).toHaveLength(7);
    expect(requestedUrls[0]).toContain('hari=14');

    const r30 = await request(app)
      .get('/api/market/history')
      .query({ commodityId: 'com_7', regionKey: 'province:Banten', days: 30 });
    expect(r30.status).toBe(200);
    expect(r30.body.data).toHaveLength(30);
    expect(requestedUrls[1]).toContain('hari=50');

    const r90 = await request(app)
      .get('/api/market/history')
      .query({ commodityId: 'com_7', regionKey: 'province:Banten', days: 90 });
    expect(r90.status).toBe(200);
    expect(r90.body.data).toHaveLength(63);
    expect(requestedUrls[2]).toContain('hari=90');
  });
});
