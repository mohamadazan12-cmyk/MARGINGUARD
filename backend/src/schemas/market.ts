import { z } from 'zod';

// Upstream PIHPS aggregator (harga-pangan.fly.dev) schemas
export const UpstreamCommoditySchema = z.object({
  id: z.string().min(1),
  nama: z.string().min(1),
  satuan: z.string().min(1),
  urutan: z.number().int().optional(),
  kategori: z.string().nullable().optional(),
});

export const UpstreamCatalogResponseSchema = z.object({
  sumber: z.string().min(1),
  tanggal_update: z.string().min(1),
  disclaimer: z.string().optional(),
  data: z.array(UpstreamCommoditySchema),
});

export const UpstreamRegionSchema = z.object({
  level: z.enum(['provinsi', 'kabupaten_kota']),
  nama: z.string().min(1),
  provinsi: z.string().nullable(),
});

export const UpstreamRegionsResponseSchema = z.object({
  sumber: z.string().min(1),
  tanggal_update: z.string().min(1),
  disclaimer: z.string().optional(),
  data: z.array(UpstreamRegionSchema),
});

export const UpstreamLatestResponseSchema = z.object({
  sumber: z.string().min(1),
  tanggal_update: z.string().min(1),
  disclaimer: z.string().optional(),
  tanggal: z.string().nullable(),
  data: z.array(
    z.object({
      komoditas: z.object({
        id: z.string().min(1),
        nama: z.string().min(1),
        satuan: z.string().min(1),
      }),
      harga: z.array(
        z.object({
          wilayah: UpstreamRegionSchema,
          harga: z.number().finite().positive(),
        })
      ),
    })
  ),
});

export const UpstreamHistoryResponseSchema = z.object({
  sumber: z.string().min(1),
  tanggal_update: z.string().min(1),
  disclaimer: z.string().optional(),
  data: z.array(
    z.object({
      komoditas: z.object({
        id: z.string().min(1),
        nama: z.string().min(1),
        satuan: z.string().min(1),
      }),
      wilayah: UpstreamRegionSchema,
      riwayat: z.array(
        z.object({
          tanggal: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          harga: z.number().finite().positive(),
        })
      ),
    })
  ),
});

// Internal normalized DTOs
export type MarketDataStatus = 'live_fresh' | 'cached_fresh' | 'stale' | 'unavailable';

export interface NormalizedMeta {
  source: string;
  marketType: string;
  fetchedAt: string;
  observedAt?: string | null;
  status: MarketDataStatus;
  reason?: string;
  disclaimer?: string;
  fallbackSuggestion?: {
    regionKey: string;
    regionName: string;
    message: string;
  };
}

export interface NormalizedCommodity {
  provider: 'pihps_aggregator';
  externalId: string;
  label: string;
  category: string;
  referenceUnit: string;
  marketType: 'pasar_tradisional';
  source: string;
}

export interface NormalizedRegion {
  key: string;
  level: 'province' | 'city';
  name: string;
  parentProvince: string | null;
  provider: 'pihps_aggregator';
}

export interface NormalizedObservation {
  provider: 'pihps_aggregator';
  commodityId: string;
  commodityLabel: string;
  regionKey: string;
  regionName: string;
  regionLevel: 'province' | 'city';
  marketType: 'pasar_tradisional';
  unit: string;
  priceRp: number;
  observedDate: string;
  fetchedAt: string;
  provenance: 'live' | 'cached' | 'stale';
  valid: true;
}

// Whitelisted query parameter validators (no arbitrary upstream URLs)
export const CommodityIdParamSchema = z
  .string()
  .trim()
  .regex(/^com_\d{1,3}$/, 'ID komoditas harus mengikuti format katalog terverifikasi (mis. com_7).');

export const RegionKeyParamSchema = z
  .string()
  .trim()
  .min(3)
  .max(120)
  .regex(
    /^(province:[A-Za-z0-9 .,'()-]+|city:[A-Za-z0-9 .,'()-]+:[A-Za-z0-9 .,'()-]+)$/,
    'Format regionKey tidak valid (gunakan province:<Nama> atau city:<Provinsi>:<Kota>).'
  );

export const RegionsQuerySchema = z.object({
  level: z.enum(['province', 'city', 'provinsi', 'kabupaten_kota']).optional(),
  province: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[A-Za-z0-9 .,'()-]+$/)
    .optional(),
  refresh: z.enum(['true', 'false']).optional(),
});

export const LatestQuerySchema = z.object({
  commodityId: CommodityIdParamSchema,
  regionKey: RegionKeyParamSchema,
  refresh: z.enum(['true', 'false']).optional(),
});

export const HistoryQuerySchema = z.object({
  commodityId: CommodityIdParamSchema,
  regionKey: RegionKeyParamSchema,
  days: z.coerce.number().int().refine((v) => v === 7 || v === 30 || v === 90, {
    message: 'days harus salah satu dari 7, 30, atau 90',
  }),
  refresh: z.enum(['true', 'false']).optional(),
});

export interface ParsedRegionKey {
  level: 'province' | 'city';
  name: string;
  province: string | null;
}

export function parseRegionKey(regionKey: string): ParsedRegionKey {
  if (regionKey.startsWith('province:')) {
    const name = regionKey.slice('province:'.length).trim();
    return { level: 'province', name, province: null };
  }
  const rest = regionKey.slice('city:'.length);
  const colonIdx = rest.indexOf(':');
  const province = rest.slice(0, colonIdx).trim();
  const name = rest.slice(colonIdx + 1).trim();
  return { level: 'city', name, province };
}

export function buildRegionKey(level: 'province' | 'city', name: string, province: string | null): string {
  if (level === 'province') {
    return `province:${name}`;
  }
  return `city:${province ?? ''}:${name}`;
}
