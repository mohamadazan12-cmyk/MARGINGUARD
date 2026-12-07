import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatRp } from '../../lib/format';
import { formatChartAxisRp } from './chartUtils';

export interface PurchaseIngredientSpend {
  ingredientName: string;
  totalRp: number;
  count: number;
}

function truncateLabel(name: string, maxLen = 14): string {
  const cleaned = name.trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen - 1)}…`;
}

export function PurchaseSummaryChart({ data }: { data: PurchaseIngredientSpend[] }) {
  const sanitized = useMemo(() => {
    if (!Array.isArray(data)) return [];
    const sorted = data
      .filter((d) => d && typeof d.ingredientName === 'string' && Number.isFinite(d.totalRp) && d.totalRp > 0)
      .sort((a, b) => b.totalRp - a.totalRp);

    if (sorted.length <= 8) {
      return sorted.map((item) => ({
        ...item,
        shortName: truncateLabel(item.ingredientName),
      }));
    }

    const top = sorted.slice(0, 7);
    const rest = sorted.slice(7);
    const otherTotal = rest.reduce((acc, cur) => acc + cur.totalRp, 0);
    const otherCount = rest.reduce((acc, cur) => acc + cur.count, 0);

    return [
      ...top.map((item) => ({
        ...item,
        shortName: truncateLabel(item.ingredientName),
      })),
      {
        ingredientName: `Bahan lainnya (${rest.length})`,
        shortName: 'Lainnya',
        totalRp: otherTotal,
        count: otherCount,
      },
    ];
  }, [data]);

  if (sanitized.length === 0) {
    return (
      <div
        data-testid="purchase-chart-empty"
        className="flex h-[240px] w-full items-center justify-center rounded-[14px] border border-dashed border-[var(--border)] bg-[var(--surface-muted)]/40 p-4 text-center text-xs text-[var(--foreground-muted)]"
      >
        Belum ada data pembelian bahan pada periode ini untuk ditampilkan pada grafik.
      </div>
    );
  }

  return (
    <div
      className="h-[250px] w-full min-w-0"
      data-testid="purchase-summary-chart"
      aria-label="Grafik total pengeluaran belanja per bahan baku"
    >
      <ResponsiveContainer width="100%" height={250} minWidth={0}>
        <BarChart data={sanitized} margin={{ top: 10, right: 12, left: 4, bottom: 4 }}>
          <defs>
            <pattern
              id="mgPurchaseHatch"
              patternUnits="userSpaceOnUse"
              width="6"
              height="6"
              patternTransform="rotate(45)"
            >
              <rect width="6" height="6" fill="var(--chart-primary)" fillOpacity="0.18" />
              <line
                x1="0"
                y1="0"
                x2="0"
                y2="6"
                stroke="var(--chart-primary)"
                strokeWidth="2.2"
                strokeOpacity="0.72"
              />
            </pattern>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
          <XAxis
            dataKey="shortName"
            tick={{ fontSize: 11, fill: 'var(--foreground-muted)' }}
            axisLine={{ stroke: 'var(--chart-grid)' }}
            tickLine={false}
            interval={0}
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
            labelFormatter={(_label, payload) => {
              const row = payload?.[0]?.payload as PurchaseIngredientSpend | undefined;
              return row ? `${row.ingredientName} (${row.count} transaksi)` : '';
            }}
            formatter={(val: number) => [formatRp(Number(val)), 'Total Belanja']}
          />
          <Bar
            dataKey="totalRp"
            name="Total Belanja"
            radius={[8, 8, 0, 0]}
            maxBarSize={42}
            isAnimationActive={false}
          >
            {sanitized.map((entry, idx) => (
              <Cell
                key={entry.ingredientName}
                fill={idx === 0 ? 'var(--chart-primary)' : 'url(#mgPurchaseHatch)'}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
