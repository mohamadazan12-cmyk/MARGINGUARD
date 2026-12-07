import { useMemo } from 'react';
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
import { formatDateId, formatRp } from '../../lib/format';
import { formatChartAxisRp, formatShortAxisDate } from './chartUtils';

export function DashboardTrendChart({ data }: { data: DailyTrendPoint[] }) {
  const sanitized = useMemo(() => {
    if (!Array.isArray(data)) return [];
    return data
      .filter((d) => d && typeof d.date === 'string' && d.date.trim().length > 0)
      .map((d) => ({
        ...d,
        revenueRp: Number.isFinite(d.revenueRp) ? d.revenueRp : 0,
        operatingProfitRp: Number.isFinite(d.operatingProfitRp) ? d.operatingProfitRp : 0,
        netCashflowRp: Number.isFinite(d.netCashflowRp) ? d.netCashflowRp : 0,
      }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [data]);

  if (sanitized.length === 0) {
    return (
      <div
        data-testid="dashboard-chart-empty"
        className="flex h-[224px] w-full items-center justify-center rounded-[14px] border border-dashed border-[var(--border)] bg-[var(--surface-muted)]/40 p-4 text-center text-xs text-[var(--foreground-muted)]"
      >
        Belum ada data tren transaksi untuk rentang tanggal ini.
      </div>
    );
  }

  // Highlight the latest active day in crisp solid primary, prior days in editorial hatched primary
  let lastActiveIndex = -1;
  for (let i = sanitized.length - 1; i >= 0; i--) {
    if (sanitized[i]?.hasTransaction) {
      lastActiveIndex = i;
      break;
    }
  }

  return (
    <div
      className="h-[224px] w-full min-w-0"
      data-testid="dashboard-trend-chart"
      aria-label="Grafik tren harian omzet, laba operasional, dan arus kas bersih"
    >
      <ResponsiveContainer width="100%" height={224} minWidth={0}>
        <BarChart data={sanitized} margin={{ top: 8, right: 6, left: -4, bottom: 0 }} barGap={4}>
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
            minTickGap={16}
            tickFormatter={formatShortAxisDate}
          />
          <YAxis
            tick={{ fontSize: 11, fill: 'var(--foreground-muted)' }}
            axisLine={false}
            tickLine={false}
            width={56}
            tickFormatter={formatChartAxisRp}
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
            labelFormatter={(label) => formatDateId(String(label))}
            formatter={(val: number) => formatRp(Number(val))}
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
            name="Total Penjualan"
            radius={[6, 6, 0, 0]}
            maxBarSize={22}
            isAnimationActive={false}
          >
            {sanitized.map((entry, idx) => (
              <Cell
                key={entry.date}
                fill={idx === lastActiveIndex ? 'var(--chart-primary)' : 'url(#mgPrimaryHatch)'}
              />
            ))}
          </Bar>
          <Bar
            dataKey="operatingProfitRp"
            name="Estimasi Laba Usaha"
            fill="var(--chart-secondary)"
            radius={[6, 6, 0, 0]}
            maxBarSize={18}
            isAnimationActive={false}
          />
          <Bar
            dataKey="netCashflowRp"
            name="Arus Kas Bersih"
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
