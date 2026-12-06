import {
  CartesianGrid,
  Line,
  LineChart,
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
        <LineChart data={data} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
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
              borderColor: 'var(--border-strong)',
              borderRadius: '10px',
              color: 'var(--foreground)',
              fontSize: '12px',
              boxShadow: 'var(--shadow-md)',
            }}
            labelStyle={{ color: 'var(--foreground-muted)', marginBottom: '4px', fontWeight: 600 }}
            formatter={(v: number) => formatRp(v)}
          />
          <Line
            type="monotone"
            dataKey="priceRp"
            name="Harga Referensi (Rp)"
            stroke="var(--chart-primary)"
            strokeWidth={2.25}
            dot={{ r: 3, fill: 'var(--chart-primary)', strokeWidth: 0 }}
            activeDot={{ r: 5 }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
