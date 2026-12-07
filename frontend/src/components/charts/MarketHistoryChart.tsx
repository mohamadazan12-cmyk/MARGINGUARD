import { useMemo } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { Observation } from '../../domain/types';
import { formatDateId, formatRp } from '../../lib/format';
import {
  computeMarketYAxisDomain,
  formatChartAxisRp,
  formatShortAxisDate,
  sanitizeMarketHistorySeries,
} from './chartUtils';

export function MarketHistoryChart({ data }: { data: Observation[] }) {
  const sanitized = useMemo(() => sanitizeMarketHistorySeries(data), [data]);
  const yDomain = useMemo(() => computeMarketYAxisDomain(sanitized), [sanitized]);

  if (sanitized.length === 0) {
    return (
      <div
        data-testid="market-chart-empty"
        className="flex h-[260px] w-full items-center justify-center rounded-[14px] border border-dashed border-[var(--border)] bg-[var(--surface-muted)]/40 p-4 text-center text-xs text-[var(--foreground-muted)]"
      >
        Belum ada titik observasi harga yang valid untuk ditampilkan pada grafik.
      </div>
    );
  }

  return (
    <div className="space-y-2" data-testid="market-history-chart">
      <div
        className="h-[260px] w-full min-w-0"
        aria-label="Grafik riwayat referensi harga komoditas"
      >
        <ResponsiveContainer width="100%" height={260} minWidth={0}>
          <AreaChart data={sanitized} margin={{ top: 10, right: 12, left: 4, bottom: 0 }}>
            <defs>
              <linearGradient id="mgMarketAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--chart-primary)" stopOpacity={0.24} />
                <stop offset="100%" stopColor="var(--chart-primary)" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
            <XAxis
              dataKey="observedDate"
              tick={{ fontSize: 11, fill: 'var(--foreground-muted)' }}
              axisLine={{ stroke: 'var(--chart-grid)' }}
              tickLine={false}
              minTickGap={22}
              tickFormatter={formatShortAxisDate}
            />
            <YAxis
              domain={yDomain}
              tick={{ fontSize: 11, fill: 'var(--foreground-muted)' }}
              axisLine={false}
              tickLine={false}
              width={56}
              tickFormatter={formatChartAxisRp}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: 'var(--surface-elevated)',
                borderColor: 'var(--border)',
                borderRadius: '14px',
                color: 'var(--foreground)',
                fontSize: '12px',
                boxShadow: 'var(--shadow-md)',
                padding: '10px 12px',
              }}
              labelStyle={{ color: 'var(--foreground-muted)', marginBottom: '4px', fontWeight: 600 }}
              labelFormatter={(label) => formatDateId(String(label))}
              formatter={(v: number) => [formatRp(Number(v)), 'Harga Acuan']}
            />
            <Area
              type="monotone"
              dataKey="priceRp"
              name="Harga Acuan (Rp)"
              stroke="var(--chart-primary)"
              strokeWidth={2.5}
              fill="url(#mgMarketAreaGrad)"
              dot={{
                r: sanitized.length === 1 ? 5.5 : sanitized.length <= 14 ? 3.5 : 2,
                fill: 'var(--chart-primary)',
                stroke: 'var(--surface)',
                strokeWidth: 1.5,
              }}
              activeDot={{ r: 5.5 }}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      {sanitized.length === 1 && (
        <p className="text-[11px] text-[var(--foreground-muted)]" data-testid="market-chart-single-point-note">
          Baru tersedia 1 titik observasi pada rentang ini. Pilih periode 30 Hari atau 90 Hari untuk melihat pergerakan tren harga lebih panjang.
        </p>
      )}
    </div>
  );
}
