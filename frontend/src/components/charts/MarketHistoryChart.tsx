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
import { formatRp } from '../../lib/format';

export function MarketHistoryChart({ data }: { data: Observation[] }) {
  return (
    <div className="h-64 w-full" aria-label="Grafik riwayat referensi harga komoditas">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 10, right: 12, left: 4, bottom: 0 }}>
          <defs>
            <linearGradient id="mgMarketAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--chart-primary)" stopOpacity={0.22} />
              <stop offset="100%" stopColor="var(--chart-primary)" stopOpacity={0.01} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
          <XAxis
            dataKey="observedDate"
            tick={{ fontSize: 11, fill: 'var(--foreground-muted)' }}
            axisLine={{ stroke: 'var(--chart-grid)' }}
            tickLine={false}
            tickFormatter={(d: string) => d.slice(5)}
          />
          <YAxis
            tick={{ fontSize: 11, fill: 'var(--foreground-muted)' }}
            axisLine={false}
            tickLine={false}
            width={52}
            tickFormatter={(v: number) => `${Math.round(v / 1000)}rb`}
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
            formatter={(v: number) => formatRp(v)}
          />
          <Area
            type="monotone"
            dataKey="priceRp"
            name="Harga Referensi (Rp)"
            stroke="var(--chart-primary)"
            strokeWidth={2.5}
            fill="url(#mgMarketAreaGrad)"
            dot={{ r: 3.5, fill: 'var(--chart-primary)', stroke: 'var(--surface)', strokeWidth: 1.5 }}
            activeDot={{ r: 5.5 }}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
