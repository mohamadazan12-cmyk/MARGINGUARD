import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DailyTrendPoint } from '../../domain/finance';
import { formatRp } from '../../lib/format';

export function DashboardTrendChart({ data }: { data: DailyTrendPoint[] }) {
  // Highlight the latest active day in crisp solid primary, prior days in editorial hatched primary
  let lastActiveIndex = -1;
  for (let i = data.length - 1; i >= 0; i--) {
    if (data[i]?.hasTransaction) {
      lastActiveIndex = i;
      break;
    }
  }

  return (
    <div
      className="h-56 w-full"
      aria-label="Grafik tren harian omzet, laba operasional, dan arus kas bersih"
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 6, left: -8, bottom: 0 }} barGap={4}>
          <defs>
            <pattern
              id="mgPrimaryHatch"
              patternUnits="userSpaceOnUse"
              width="6"
              height="6"
              patternTransform="rotate(45)"
            >
              <rect width="6" height="6" fill="var(--chart-primary)" fillOpacity="0.16" />
              <line
                x1="0"
                y1="0"
                x2="0"
                y2="6"
                stroke="var(--chart-primary)"
                strokeWidth="2.2"
                strokeOpacity="0.68"
              />
            </pattern>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
          <XAxis
            dataKey="date"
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
            cursor={{ fill: 'var(--surface-muted)', opacity: 0.55 }}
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
            formatter={(val: number) => formatRp(val)}
          />
          <Legend
            iconType="circle"
            iconSize={8}
            wrapperStyle={{
              fontSize: '11.5px',
              color: 'var(--foreground-secondary)',
              paddingTop: '8px',
            }}
          />
          <Bar
            dataKey="revenueRp"
            name="Omzet"
            radius={[6, 6, 0, 0]}
            maxBarSize={22}
            isAnimationActive={false}
          >
            {data.map((entry, idx) => (
              <Cell
                key={entry.date}
                fill={idx === lastActiveIndex ? 'var(--chart-primary)' : 'url(#mgPrimaryHatch)'}
              />
            ))}
          </Bar>
          <Bar
            dataKey="operatingProfitRp"
            name="Laba Ops (Est.)"
            fill="var(--chart-secondary)"
            radius={[6, 6, 0, 0]}
            maxBarSize={18}
            isAnimationActive={false}
          />
          <Bar
            dataKey="netCashflowRp"
            name="Kas Bersih"
            fill="var(--chart-tertiary)"
            radius={[6, 6, 0, 0]}
            maxBarSize={18}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
