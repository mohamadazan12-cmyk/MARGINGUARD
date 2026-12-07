import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ScenarioResultSnapshot } from '../../domain/types';
import type { ProfitVolumeChartPoint } from '../../domain/simulator';
import { formatRp } from '../../lib/format';

const SCENARIO_STROKES = [
  'var(--chart-primary)',
  'var(--danger-bar)',
  'var(--chart-secondary)',
];

export function SimulatorSensitivityChart({
  data,
  results,
}: {
  data: ProfitVolumeChartPoint[];
  results: ScenarioResultSnapshot[];
}) {
  return (
    <div
      className="h-64 w-full"
      aria-label="Grafik perbandingan laba operasional vs volume penjualan"
    >
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 10, right: 12, left: 4, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
          <XAxis
            dataKey="volume"
            tick={{ fontSize: 11, fill: 'var(--foreground-muted)' }}
            axisLine={{ stroke: 'var(--chart-grid)' }}
            tickLine={false}
          />
          <YAxis
            tick={{ fontSize: 11, fill: 'var(--foreground-muted)' }}
            axisLine={false}
            tickLine={false}
            width={54}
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
            labelFormatter={(l) => `${l} porsi/hari`}
          />
          <Legend
            iconType="circle"
            iconSize={8}
            wrapperStyle={{ fontSize: '12px', color: 'var(--foreground-secondary)', paddingTop: '8px' }}
          />
          <Line
            type="monotone"
            dataKey="baselineProfitRp"
            name="Kondisi Awal"
            stroke="var(--chart-neutral)"
            strokeDasharray="5 5"
            strokeWidth={2}
            dot={false}
            isAnimationActive={false}
          />
          {results.map((r, i) => (
            <Line
              key={r.candidateId}
              type="monotone"
              dataKey={r.candidateId}
              name={r.label}
              stroke={SCENARIO_STROKES[i % SCENARIO_STROKES.length]}
              strokeWidth={2.5}
              dot={false}
              isAnimationActive={false}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
