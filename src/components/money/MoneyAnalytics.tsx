import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CurrencyCode,
  FinanceAccount,
  FinanceBudget,
  FinanceGoal,
  FinanceTransaction,
} from '../../types';
import {
  computeAccountBalance,
  computeMonthlyCategorySpent,
  computeMonthlyTrend,
  currentMonthKey,
  formatMoney,
  prevMonthKey,
} from '../../lib/finance';

const CHART_COLORS = [
  'var(--accent-primary)',
  'var(--accent-secondary)',
  'var(--accent-highlight)',
  'var(--color-success)',
  'var(--color-error)',
  'var(--text-secondary)',
];

interface MoneyAnalyticsProps {
  accounts: FinanceAccount[];
  transactions: FinanceTransaction[];
  budgets: FinanceBudget[];
  goals: FinanceGoal[];
  currency: CurrencyCode;
  useBangladeshiGrouping: boolean;
  isDarkActive: boolean;
}

export const MoneyAnalytics: React.FC<MoneyAnalyticsProps> = ({
  accounts,
  transactions,
  budgets,
  goals,
  currency,
  useBangladeshiGrouping,
  isDarkActive: _isDarkActive,
}) => {
  const thisMonth = currentMonthKey();
  const lastMonth = prevMonthKey(thisMonth);

  const trend = useMemo(
    () => computeMonthlyTrend(transactions, currency, 6),
    [transactions, currency]
  );

  const catTotals = useMemo(
    () => computeMonthlyCategorySpent(transactions, thisMonth, currency),
    [transactions, thisMonth, currency]
  );

  const pieData = useMemo(
    () =>
      Object.entries(catTotals)
        .filter(([, v]) => v > 0)
        .sort((a, b) => b[1] - a[1])
        .map(([name, value]) => ({ name, value })),
    [catTotals]
  );

  const accountData = useMemo(
    () =>
      accounts
        .filter((a) => a.currency === currency)
        .map((a) => ({
          name: a.name,
          balance: Math.max(0, computeAccountBalance(a, transactions)),
          color: a.color || 'var(--accent-primary)',
        })),
    [accounts, transactions, currency]
  );

  const thisMonthStats = trend[trend.length - 1] || { income: 0, expense: 0, net: 0 };
  const lastMonthStats = trend[trend.length - 2] || { income: 0, expense: 0, net: 0 };

  const lastCatTotals = useMemo(
    () => computeMonthlyCategorySpent(transactions, lastMonth, currency),
    [transactions, lastMonth, currency]
  );

  const budgetPerf = useMemo(() => {
    const active = budgets.filter((b) => b.monthKey === thisMonth && b.currency === currency && b.category !== '__overall__');
    return active.map((b) => ({
      category: b.category,
      budget: b.limitAmount,
      spent: catTotals[b.category] || 0,
    }));
  }, [budgets, thisMonth, currency, catTotals]);

  const axisColor = 'var(--text-secondary)';
  const gridColor = 'var(--border-muted)';
  const tooltipStyle = {
    backgroundColor: 'var(--surface-card)',
    border: '1px solid var(--border-muted)',
    borderRadius: '0.5rem',
    fontSize: '12px',
    color: 'var(--text-primary)',
  };

  const fmt = (v: number) => formatMoney(v, currency, useBangladeshiGrouping);

  if (transactions.length === 0 && accounts.length === 0) {
    return (
      <section className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-10 text-center text-xs text-[var(--text-secondary)]">
        Add your first financial account and transaction to see live charts, spending trends, and reports. No fabricated sample data is shown.
      </section>
    );
  }

  // Real data-driven comparison lines
  const expenseDelta = thisMonthStats.expense - lastMonthStats.expense;
  const incomeDelta = thisMonthStats.income - lastMonthStats.income;
  const totalGoalTarget = goals.filter((g) => g.currency === currency).reduce((s, g) => s + g.targetAmount, 0);
  const totalGoalSaved = goals.filter((g) => g.currency === currency).reduce((s, g) => s + g.currentAmount, 0);
  const topCat = pieData[0];

  return (
    <div className="space-y-5">
      {/* Period Comparison KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <section className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-4">
          <p className="text-xs text-[var(--text-secondary)]">This Month Net Cash Flow</p>
          <p
            className={`ld-glass-num ld-glass-num-sm mt-1 font-mono tabular-nums text-xl font-bold ${
              thisMonthStats.net >= 0
                ? 'text-[var(--color-success-text)]'
                : 'text-[var(--color-error-text)]'
            }`}
          >
            {fmt(thisMonthStats.net)}
          </p>
          <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
            Last month: <span className="font-mono">{fmt(lastMonthStats.net)}</span>
          </p>
        </section>

        <section className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-4">
          <p className="text-xs text-[var(--text-secondary)]">Income vs Last Month</p>
          <p className="ld-glass-num ld-glass-num-sm mt-1 font-mono tabular-nums text-xl font-bold text-[var(--text-primary)]">
            {incomeDelta >= 0 ? '+' : ''}
            {fmt(incomeDelta)}
          </p>
          <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
            {fmt(thisMonthStats.income)} this month
          </p>
        </section>

        <section className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-4">
          <p className="text-xs text-[var(--text-secondary)]">Spending vs Last Month</p>
          <p className="ld-glass-num ld-glass-num-sm mt-1 font-mono tabular-nums text-xl font-bold text-[var(--text-primary)]">
            {expenseDelta >= 0 ? '+' : ''}
            {fmt(expenseDelta)}
          </p>
          <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
            {topCat
              ? `Top category: ${topCat.name} (${fmt(topCat.value)})`
              : 'No expenses recorded this month'}
          </p>
        </section>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-5">
          <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-3">
            Income vs Expenses (6 Months)
          </h3>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={trend}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                <XAxis dataKey="label" tick={{ fill: axisColor, fontSize: 11 }} />
                <YAxis tick={{ fill: axisColor, fontSize: 11 }} />
                <Tooltip contentStyle={tooltipStyle} formatter={(val) => fmt(Number(val))} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="income" name="Income" fill="var(--color-success)" radius={[4, 4, 0, 0]} />
                <Bar dataKey="expense" name="Expenses" fill="var(--color-error)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-5">
          <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-3">
            Monthly Cash Flow Trend
          </h3>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trend}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                <XAxis dataKey="label" tick={{ fill: axisColor, fontSize: 11 }} />
                <YAxis tick={{ fill: axisColor, fontSize: 11 }} />
                <Tooltip contentStyle={tooltipStyle} formatter={(val) => fmt(Number(val))} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="income" name="Income" stroke="var(--color-success)" strokeWidth={2} dot={{ r: 3 }} />
                <Line type="monotone" dataKey="expense" name="Expense" stroke="var(--color-error)" strokeWidth={2} dot={{ r: 3 }} />
                <Line type="monotone" dataKey="net" name="Net Flow" stroke="var(--accent-primary)" strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-5">
          <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-3">
            Spending by Category (This Month)
          </h3>
          {pieData.length === 0 ? (
            <p className="py-16 text-center text-xs text-[var(--text-secondary)]">
              No category expenses recorded this month yet.
            </p>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pieData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={86}
                    paddingAngle={2}
                  >
                    {pieData.map((_, idx) => (
                      <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={tooltipStyle} formatter={(val) => fmt(Number(val))} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-5">
          <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-3">
            Account Balance Distribution
          </h3>
          {accountData.length === 0 ? (
            <p className="py-16 text-center text-xs text-[var(--text-secondary)]">
              No {currency} accounts created yet.
            </p>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={accountData} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                  <XAxis type="number" tick={{ fill: axisColor, fontSize: 11 }} />
                  <YAxis type="category" dataKey="name" width={100} tick={{ fill: axisColor, fontSize: 11 }} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(val) => fmt(Number(val))} />
                  <Bar dataKey="balance" name="Balance" radius={[0, 4, 4, 0]}>
                    {accountData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color || CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      {/* Budget Performance & Savings Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-5">
          <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-3">
            Budget Performance (This Month)
          </h3>
          {budgetPerf.length === 0 ? (
            <p className="py-10 text-center text-xs text-[var(--text-secondary)]">
              Set monthly category budgets to track performance here.
            </p>
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={budgetPerf}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                  <XAxis dataKey="category" tick={{ fill: axisColor, fontSize: 10 }} />
                  <YAxis tick={{ fill: axisColor, fontSize: 11 }} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(val) => fmt(Number(val))} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="budget" name="Budget" fill="var(--text-secondary)" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="spent" name="Spent" fill="var(--accent-primary)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-5 space-y-3">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Savings & Category Comparison
          </h3>
          <div className="space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">Overall Savings Progress</span>
              <span className="font-mono tabular-nums font-semibold text-[var(--text-primary)]">
                {fmt(totalGoalSaved)} / {fmt(totalGoalTarget)}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-elevated)]">
              <div
                className="h-full rounded-full bg-[var(--color-success)]"
                style={{
                  width: `${totalGoalTarget > 0 ? Math.min(100, (totalGoalSaved / totalGoalTarget) * 100) : 0}%`,
                }}
              />
            </div>
          </div>
          {pieData.length > 0 && (
            <div className="pt-2 border-t border-[var(--border-muted)] space-y-1.5">
              {pieData.slice(0, 4).map((item) => {
                const prev = lastCatTotals[item.name] || 0;
                const diff = item.value - prev;
                return (
                  <div key={item.name} className="flex items-center justify-between text-xs">
                    <span className="text-[var(--text-strong)]">{item.name}</span>
                    <span className="font-mono tabular-nums text-[11px] text-[var(--text-secondary)]">
                      {fmt(item.value)}{' '}
                      <span className={diff > 0 ? 'text-[var(--color-error-text)]' : 'text-[var(--color-success-text)]'}>
                        ({diff >= 0 ? '+' : ''}
                        {fmt(diff)} vs last mo)
                      </span>
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
