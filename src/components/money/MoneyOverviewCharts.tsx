import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

interface TrendDatum {
  label: string;
  income: number;
  expense: number;
}

interface IncomeVsExpensesChartProps {
  data: TrendDatum[];
  gridColor: string;
  axisColor: string;
  tooltipStyle: React.CSSProperties;
  formatValue: (val: number) => string;
}

export const IncomeVsExpensesChart: React.FC<IncomeVsExpensesChartProps> = ({
  data,
  gridColor,
  axisColor,
  tooltipStyle,
  formatValue,
}) => (
  <ResponsiveContainer width="100%" height="100%">
    <BarChart data={data}>
      <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
      <XAxis dataKey="label" tick={{ fill: axisColor, fontSize: 11 }} />
      <YAxis tick={{ fill: axisColor, fontSize: 11 }} />
      <Tooltip contentStyle={tooltipStyle} formatter={(val) => formatValue(Number(val))} />
      <Bar dataKey="income" name="Income" fill="var(--color-success)" radius={[4, 4, 0, 0]} />
      <Bar dataKey="expense" name="Spent" fill="var(--color-error)" radius={[4, 4, 0, 0]} />
    </BarChart>
  </ResponsiveContainer>
);

interface CategoryPieDatum {
  name: string;
  value: number;
}

interface SpendingByCategoryChartProps {
  data: CategoryPieDatum[];
  colors: readonly string[];
  tooltipStyle: React.CSSProperties;
  formatValue: (val: number) => string;
}

export const SpendingByCategoryChart: React.FC<SpendingByCategoryChartProps> = ({
  data,
  colors,
  tooltipStyle,
  formatValue,
}) => (
  <ResponsiveContainer width="100%" height="100%">
    <PieChart>
      <Pie
        data={data}
        dataKey="value"
        nameKey="name"
        cx="50%"
        cy="50%"
        innerRadius={44}
        outerRadius={76}
        paddingAngle={2}
      >
        {data.map((_, idx) => (
          <Cell key={idx} fill={colors[idx % colors.length]} />
        ))}
      </Pie>
      <Tooltip contentStyle={tooltipStyle} formatter={(val) => formatValue(Number(val))} />
    </PieChart>
  </ResponsiveContainer>
);
