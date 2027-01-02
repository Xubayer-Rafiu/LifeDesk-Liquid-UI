import React, { useMemo, useState } from 'react';
import { LayoutGroup, motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Edit3,
  PiggyBank,
  Plus,
  Repeat,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { ColorPickerField } from '../common/ColorPickerField';
import {
  CurrencyCode,
  EXPENSE_CATEGORIES,
  FinanceAccount,
  FinanceAccountType,
  FinanceBudget,
  FinanceGoal,
  FinanceGoalContribution,
  FinanceRecurrenceFrequency,
  FinanceRecurring,
  FinanceTransaction,
  INCOME_CATEGORIES,
} from '../../types';
import { generateId } from '../../lib/db';
import {
  ACCOUNT_COLORS,
  CURRENCY_META,
  RecurringOccurrence,
  computeAccountBalance,
  computeMonthlyCategorySpent,
  currentMonthKey,
  formatMoney,
  formatMonthLabel,
  getUpcomingRecurringOccurrences,
  prevMonthKey,
  roundMoney,
  todayISO,
} from '../../lib/finance';
import { MotionModal } from '../common/MotionModal';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { BUTTON_TAP } from '../../lib/motion';
import { SPRING_MORPH } from '../../motion/springs';

const ACCOUNT_TYPE_LABELS: Record<FinanceAccountType, string> = {
  cash: 'Cash',
  bank: 'Bank Account',
  mobile_banking: 'Mobile Banking',
  savings: 'Savings',
  other: 'Other',
};

const FREQ_LABELS: Record<FinanceRecurrenceFrequency, string> = {
  daily: 'Daily',
  weekly: 'Weekly',
  monthly: 'Monthly',
  yearly: 'Yearly',
  custom: 'Custom (days)',
};

// ============================================================
// 1. Accounts View
// ============================================================
interface AccountsViewProps {
  accounts: FinanceAccount[];
  transactions: FinanceTransaction[];
  defaultCurrency: CurrencyCode;
  useBangladeshiGrouping: boolean;
  onSaveAccount: (account: FinanceAccount) => void;
  onDeleteAccount: (id: string) => void;
}

export const AccountsView: React.FC<AccountsViewProps> = ({
  accounts,
  transactions,
  defaultCurrency,
  useBangladeshiGrouping,
  onSaveAccount,
  onDeleteAccount,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<FinanceAccount | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FinanceAccount | null>(null);

  const [name, setName] = useState('');
  const [type, setType] = useState<FinanceAccountType>('cash');
  const [currency, setCurrency] = useState<CurrencyCode>(defaultCurrency);
  const [openingBalance, setOpeningBalance] = useState('0');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState(ACCOUNT_COLORS[0]);
  const [includeInBalance, setIncludeInBalance] = useState(true);

  const openNew = () => {
    setEditing(null);
    setName('');
    setType('cash');
    setCurrency(defaultCurrency);
    setOpeningBalance('0');
    setDescription('');
    setColor(ACCOUNT_COLORS[accounts.length % ACCOUNT_COLORS.length]);
    setIncludeInBalance(true);
    setModalOpen(true);
  };

  const openEdit = (acc: FinanceAccount) => {
    setEditing(acc);
    setName(acc.name);
    setType(acc.type);
    setCurrency(acc.currency);
    setOpeningBalance(String(acc.openingBalance));
    setDescription(acc.description || '');
    setColor(acc.color || ACCOUNT_COLORS[0]);
    setIncludeInBalance(acc.includeInBalance);
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const nowIso = new Date().toISOString();
    onSaveAccount({
      id: editing?.id || generateId(),
      name: name.trim(),
      type,
      currency,
      openingBalance: roundMoney(Number(openingBalance) || 0),
      description: description.trim(),
      color,
      icon: type,
      includeInBalance,
      createdAt: editing?.createdAt || nowIso,
      updatedAt: nowIso,
      syncVersion: editing?.syncVersion,
      originDeviceId: editing?.originDeviceId,
    });
    setModalOpen(false);
  };

  const totalByCurrency = useMemo(() => {
    const map = new Map<CurrencyCode, number>();
    for (const acc of accounts) {
      if (!acc.includeInBalance) continue;
      const bal = computeAccountBalance(acc, transactions);
      map.set(acc.currency, roundMoney((map.get(acc.currency) || 0) + bal));
    }
    return Array.from(map.entries());
  }, [accounts, transactions]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            Financial Accounts ({accounts.length})
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Balances update automatically from opening balances, income, expenses, refunds, adjustments, and transfers.
          </p>
        </div>
        <motion.button
          whileTap={BUTTON_TAP}
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-medium text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Account
        </motion.button>
      </div>

      {totalByCurrency.length > 0 && (
        <div className="flex flex-wrap gap-3">
          {totalByCurrency.map(([cur, total]) => (
            <section
              key={cur}
              className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] px-4 py-3"
            >
              <p className="text-[11px] text-[var(--text-secondary)]">
                Total Included ({cur})
              </p>
              <p className="ld-glass-num ld-glass-num-sm font-mono tabular-nums text-lg font-bold text-[var(--text-primary)]">
                {formatMoney(total, cur, useBangladeshiGrouping)}
              </p>
            </section>
          ))}
        </div>
      )}

      {accounts.length === 0 ? (
        <section className="ld-frosted-surface rounded-xl border border-dashed border-[var(--input-border)] bg-[var(--surface-card)] p-10 text-center space-y-2">
          <Wallet className="h-8 w-8 mx-auto text-[var(--text-secondary)]" />
          <p className="text-sm font-medium text-[var(--text-primary)]">
            No financial accounts yet
          </p>
          <p className="text-xs text-[var(--text-secondary)]">
            Add cash, bank, mobile banking, or savings accounts to start tracking your balances.
          </p>
          <button
            type="button"
            onClick={openNew}
            className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-xs font-medium text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Create First Account
          </button>
        </section>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {accounts.map((acc) => {
            const bal = computeAccountBalance(acc, transactions);
            const txCount = transactions.filter(
              (t) => t.accountId === acc.id || t.toAccountId === acc.id
            ).length;
            return (
              <section
                key={acc.id}
                className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-5 flex flex-col justify-between gap-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="h-3 w-3 rounded-sm shrink-0"
                      style={{ backgroundColor: acc.color || 'var(--accent-primary)' }}
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                        {acc.name}
                      </p>
                      <p className="text-[11px] text-[var(--text-secondary)]">
                        {ACCOUNT_TYPE_LABELS[acc.type]} · {acc.currency}
                        {!acc.includeInBalance ? ' · Excluded from total' : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEdit(acc)}
                      className="rounded p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] cursor-pointer"
                      aria-label="Edit account"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(acc)}
                      className="rounded p-1.5 text-[var(--text-secondary)] hover:bg-[var(--color-error-soft)] hover:text-[var(--color-error-text)] cursor-pointer"
                      aria-label="Delete account"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div>
                  <p className="ld-glass-num ld-glass-num-md font-mono tabular-nums text-2xl font-bold text-[var(--text-primary)]">
                    {formatMoney(bal, acc.currency, useBangladeshiGrouping)}
                  </p>
                  <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                    Opening:{' '}
                    <span className="font-mono">
                      {formatMoney(acc.openingBalance, acc.currency, useBangladeshiGrouping)}
                    </span>{' '}
                    · {txCount} txn{txCount === 1 ? '' : 's'}
                  </p>
                  {acc.description && (
                    <p className="mt-1 text-xs text-[var(--text-secondary)] truncate">
                      {acc.description}
                    </p>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}

      <MotionModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        maxWidthClass="sm:max-w-md"
        ariaLabel={editing ? 'Edit account' : 'Add account'}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              {editing ? 'Edit Account' : 'Add Financial Account'}
            </h3>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
              Account Name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Cash Wallet, bKash, City Bank"
              className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
                Account Type
              </label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as FinanceAccountType)}
                className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
              >
                {Object.entries(ACCOUNT_TYPE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
                Currency
              </label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
              >
                {(Object.keys(CURRENCY_META) as CurrencyCode[]).map((code) => (
                  <option key={code} value={code}>
                    {code} ({CURRENCY_META[code].symbol})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
              Opening Balance ({CURRENCY_META[currency].symbol})
            </label>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              value={openingBalance}
              onChange={(e) => setOpeningBalance(e.target.value)}
              className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 font-mono tabular-nums text-xs text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
              Color Marker
            </label>
            <ColorPickerField
              value={color}
              onChange={setColor}
              onCommit={setColor}
              presets={ACCOUNT_COLORS}
              inlineWithPresets
              ariaLabel="Account color marker"
              presetSizeClass="h-6 w-6 rounded-md"
              swatchShapeClass="rounded-md"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
              Notes (optional)
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional description"
              className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-[var(--text-strong)] cursor-pointer">
            <input
              type="checkbox"
              checked={includeInBalance}
              onChange={(e) => setIncludeInBalance(e.target.checked)}
              className="rounded border-[var(--input-border)] accent-[var(--accent-primary)] focus:ring-[var(--focus-ring)]"
            />
            Include in default Current Balance calculation
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-[var(--input-border)] px-4 py-2 text-xs font-medium text-[var(--text-strong)] cursor-pointer"
            >
              Cancel
            </button>
            <motion.button
              whileTap={BUTTON_TAP}
              type="submit"
              className="rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-xs font-medium text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] cursor-pointer"
            >
              {editing ? 'Save Changes' : 'Add Account'}
            </motion.button>
          </div>
        </form>
      </MotionModal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete account "${deleteTarget?.name || ''}"?`}
        description="Existing transactions referencing this account will remain in your history until edited or removed."
        confirmLabel="Delete Account"
        danger
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) onDeleteAccount(deleteTarget.id);
          setDeleteTarget(null);
        }}
      />
    </div>
  );
};

// ============================================================
// 2. Budgets View
// ============================================================
interface BudgetsViewProps {
  budgets: FinanceBudget[];
  transactions: FinanceTransaction[];
  defaultCurrency: CurrencyCode;
  useBangladeshiGrouping: boolean;
  expenseCategories?: string[];
  onSaveBudget: (budget: FinanceBudget) => void;
  onDeleteBudget: (id: string) => void;
}

export const BudgetsView: React.FC<BudgetsViewProps> = ({
  budgets,
  transactions,
  defaultCurrency,
  useBangladeshiGrouping,
  expenseCategories = EXPENSE_CATEGORIES,
  onSaveBudget,
  onDeleteBudget,
}) => {
  const [monthKey, setMonthKey] = useState(currentMonthKey());
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<FinanceBudget | null>(null);
  const [category, setCategory] = useState<string>('__overall__');
  const [limitAmount, setLimitAmount] = useState('');
  const [threshold, setThreshold] = useState('80');

  const prevKey = prevMonthKey(monthKey);
  const spentByCat = useMemo(
    () => computeMonthlyCategorySpent(transactions, monthKey, defaultCurrency),
    [transactions, monthKey, defaultCurrency]
  );
  const prevSpentByCat = useMemo(
    () => computeMonthlyCategorySpent(transactions, prevKey, defaultCurrency),
    [transactions, prevKey, defaultCurrency]
  );
  const totalSpent = useMemo(
    () => roundMoney(Object.values(spentByCat).reduce((s, v) => s + v, 0)),
    [spentByCat]
  );
  const prevTotalSpent = useMemo(
    () => roundMoney(Object.values(prevSpentByCat).reduce((s, v) => s + v, 0)),
    [prevSpentByCat]
  );

  const monthBudgets = useMemo(
    () => budgets.filter((b) => b.monthKey === monthKey && b.currency === defaultCurrency),
    [budgets, monthKey, defaultCurrency]
  );
  const overallBudget = monthBudgets.find((b) => b.category === '__overall__') || null;
  const categoryBudgets = monthBudgets.filter((b) => b.category !== '__overall__');
  const prevBudgets = useMemo(
    () => budgets.filter((b) => b.monthKey === prevKey && b.currency === defaultCurrency),
    [budgets, prevKey, defaultCurrency]
  );

  const fmt = (v: number) => formatMoney(v, defaultCurrency, useBangladeshiGrouping);

  const shiftMonth = (delta: -1 | 1) => {
    const [y, m] = monthKey.split('-').map(Number);
    const d = new Date(y, (m || 1) - 1 + delta, 1);
    setMonthKey(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };

  const handleCarryForward = () => {
    const nowIso = new Date().toISOString();
    const existingCats = new Set(monthBudgets.map((b) => b.category));
    for (const pb of prevBudgets) {
      if (existingCats.has(pb.category)) continue;
      onSaveBudget({
        ...pb,
        id: generateId(),
        monthKey,
        createdAt: nowIso,
        updatedAt: nowIso,
        syncVersion: undefined,
        originDeviceId: undefined,
      });
    }
  };

  const openNew = (presetCategory = '__overall__') => {
    setEditing(null);
    setCategory(presetCategory);
    setLimitAmount('');
    setThreshold('80');
    setModalOpen(true);
  };

  const openEdit = (b: FinanceBudget) => {
    setEditing(b);
    setCategory(b.category);
    setLimitAmount(String(b.limitAmount));
    setThreshold(String(b.alertThresholdPercent));
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(limitAmount);
    if (!Number.isFinite(num) || num <= 0) return;
    const nowIso = new Date().toISOString();
    const existingMatch = !editing
      ? monthBudgets.find((b) => b.category === category)
      : null;
    onSaveBudget({
      id: editing?.id || existingMatch?.id || generateId(),
      monthKey,
      category,
      limitAmount: roundMoney(num),
      currency: defaultCurrency,
      alertThresholdPercent: Math.max(10, Math.min(100, Number(threshold) || 80)),
      createdAt: editing?.createdAt || existingMatch?.createdAt || nowIso,
      updatedAt: nowIso,
      syncVersion: editing?.syncVersion ?? existingMatch?.syncVersion,
      originDeviceId: editing?.originDeviceId ?? existingMatch?.originDeviceId,
    });
    setModalOpen(false);
  };

  const renderProgress = (spent: number, limit: number, alertPct: number) => {
    const pct = limit > 0 ? (spent / limit) * 100 : 0;
    const remaining = roundMoney(limit - spent);
    const exceeded = spent > limit;
    const approaching = !exceeded && pct >= alertPct;
    const barColor = exceeded
      ? 'bg-[var(--color-error)]'
      : approaching
      ? 'bg-[var(--color-warning)]'
      : 'bg-[var(--accent-primary)]';
    return (
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-mono tabular-nums text-[var(--text-strong)]">
            Spent {fmt(spent)} / {fmt(limit)}
          </span>
          <span
            className={`font-mono tabular-nums font-medium ${
              exceeded
                ? 'text-[var(--color-error-text)]'
                : approaching
                ? 'text-[var(--color-warning-text)]'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            {pct.toFixed(0)}%
          </span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-elevated)]">
          <div
            className={`h-full rounded-full transition-[width,background-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${barColor}`}
            style={{ width: `${Math.min(100, pct)}%` }}
          />
        </div>
        <div className="flex items-center justify-between text-[11px]">
          <span className={exceeded ? 'text-[var(--color-error-text)]' : 'text-[var(--text-secondary)]'}>
            {exceeded
              ? `Exceeded by ${fmt(Math.abs(remaining))}`
              : `${fmt(remaining)} remaining`}
          </span>
          {(exceeded || approaching) && (
            <span
              className={`inline-flex items-center gap-1 font-medium ${
                exceeded ? 'text-[var(--color-error-text)]' : 'text-[var(--color-warning-text)]'
              }`}
            >
              <AlertTriangle className="h-3 w-3" />
              {exceeded ? 'Over budget' : 'Approaching limit'}
            </span>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => shiftMonth(-1)}
            className="rounded-lg border border-[var(--input-border)] p-1.5 hover:bg-[var(--surface-hover)] cursor-pointer"
            aria-label="Previous month"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-[140px] text-center text-sm font-semibold text-[var(--text-primary)]">
            {formatMonthLabel(monthKey)}
          </span>
          <button
            type="button"
            onClick={() => shiftMonth(1)}
            className="rounded-lg border border-[var(--input-border)] p-1.5 hover:bg-[var(--surface-hover)] cursor-pointer"
            aria-label="Next month"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {prevBudgets.length > 0 && (
            <button
              type="button"
              onClick={handleCarryForward}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--input-border)] px-3 py-2 text-xs font-medium text-[var(--text-strong)] hover:bg-[var(--surface-hover)] cursor-pointer"
            >
              <Copy className="h-3.5 w-3.5" />
              Copy from {formatMonthLabel(prevKey).split(' ')[0]}
            </button>
          )}
          <motion.button
            whileTap={BUTTON_TAP}
            type="button"
            onClick={() => openNew(overallBudget ? expenseCategories[0] || 'Other' : '__overall__')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-medium text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Set Budget
          </motion.button>
        </div>
      </div>

      {/* Overall Monthly Limit Card */}
      <section className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Overall Monthly Spending Limit ({defaultCurrency})
            </h3>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Previous month spent: <span className="font-mono">{fmt(prevTotalSpent)}</span>
            </p>
          </div>
          {overallBudget ? (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => openEdit(overallBudget)}
                className="rounded p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] cursor-pointer"
                aria-label="Edit overall budget"
              >
                <Edit3 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onDeleteBudget(overallBudget.id)}
                className="rounded p-1.5 text-[var(--text-secondary)] hover:bg-[var(--color-error-soft)] hover:text-[var(--color-error-text)] cursor-pointer"
                aria-label="Delete overall budget"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => openNew('__overall__')}
              className="text-xs font-medium text-[var(--accent-secondary)] hover:underline cursor-pointer"
            >
              + Set Limit
            </button>
          )}
        </div>
        {overallBudget ? (
          renderProgress(totalSpent, overallBudget.limitAmount, overallBudget.alertThresholdPercent)
        ) : (
          <p className="text-xs text-[var(--text-secondary)]">
            Total spent this month: <span className="ld-glass-num ld-glass-num-sm font-mono font-semibold text-[var(--text-primary)]">{fmt(totalSpent)}</span> (no monthly limit set yet).
          </p>
        )}
      </section>

      {/* Category Budgets */}
      {categoryBudgets.length === 0 ? (
        <section className="ld-frosted-surface rounded-xl border border-dashed border-[var(--input-border)] bg-[var(--surface-card)] p-8 text-center text-xs text-[var(--text-secondary)]">
          No category budgets set for {formatMonthLabel(monthKey)}. Click &ldquo;Set Budget&rdquo; to track specific spending categories.
        </section>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {categoryBudgets.map((b) => {
            const spent = spentByCat[b.category] || 0;
            const prevSpent = prevSpentByCat[b.category] || 0;
            return (
              <section
                key={b.id}
                className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-semibold text-[var(--text-primary)]">
                      {b.category}
                    </h4>
                    <p className="text-[11px] text-[var(--text-secondary)]">
                      Last month: <span className="font-mono">{fmt(prevSpent)}</span>
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(b)}
                      className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] cursor-pointer"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteBudget(b.id)}
                      className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--color-error-soft)] hover:text-[var(--color-error-text)] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                {renderProgress(spent, b.limitAmount, b.alertThresholdPercent)}
              </section>
            );
          })}
        </div>
      )}

      <MotionModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        maxWidthClass="sm:max-w-sm"
        ariaLabel="Set budget"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              {editing ? 'Edit Budget' : `Budget for ${formatMonthLabel(monthKey)}`}
            </h3>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
              Scope / Category
            </label>
            <select
              value={category}
              disabled={Boolean(editing)}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-xs text-[var(--text-primary)] disabled:opacity-60"
            >
              <option value="__overall__">Overall Monthly Spending Limit</option>
              {(category !== '__overall__' && !expenseCategories.includes(category)
                ? [category, ...expenseCategories]
                : expenseCategories
              ).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
                Limit ({CURRENCY_META[defaultCurrency].symbol})
              </label>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="1"
                required
                value={limitAmount}
                onChange={(e) => setLimitAmount(e.target.value)}
                className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 font-mono text-xs text-[var(--text-primary)]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
                Warning at (%)
              </label>
              <input
                type="number"
                inputMode="numeric"
                step={1}
                min="10"
                max="100"
                value={threshold}
                onChange={(e) => setThreshold(e.target.value)}
                onBlur={() => {
                  const n = Math.round(Number(threshold));
                  if (Number.isFinite(n)) setThreshold(String(Math.max(10, Math.min(100, n))));
                }}
                className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 font-mono text-xs text-[var(--text-primary)]"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-[var(--input-border)] px-3.5 py-2 text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <motion.button
              whileTap={BUTTON_TAP}
              type="submit"
              className="rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-xs font-medium text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] cursor-pointer"
            >
              Save Budget
            </motion.button>
          </div>
        </form>
      </MotionModal>
    </div>
  );
};

// ============================================================
// 3. Savings Goals View
// ============================================================
interface SavingsGoalsViewProps {
  goals: FinanceGoal[];
  accounts: FinanceAccount[];
  defaultCurrency: CurrencyCode;
  useBangladeshiGrouping: boolean;
  onSaveGoal: (goal: FinanceGoal) => void;
  onDeleteGoal: (id: string) => void;
}

export const SavingsGoalsView: React.FC<SavingsGoalsViewProps> = ({
  goals,
  accounts,
  defaultCurrency,
  useBangladeshiGrouping,
  onSaveGoal,
  onDeleteGoal,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<FinanceGoal | null>(null);
  const [contribGoal, setContribGoal] = useState<FinanceGoal | null>(null);
  const [contribAmount, setContribAmount] = useState('');
  const [contribDate, setContribDate] = useState(todayISO());
  const [contribNote, setContribNote] = useState('');
  const [contribAccount, setContribAccount] = useState('');

  const [name, setName] = useState('');
  const [targetAmount, setTargetAmount] = useState('');
  const [currentAmount, setCurrentAmount] = useState('0');
  const [targetDate, setTargetDate] = useState('');
  const [color, setColor] = useState('#059669');
  const [notes, setNotes] = useState('');

  const openNew = () => {
    setEditing(null);
    setName('');
    setTargetAmount('');
    setCurrentAmount('0');
    setTargetDate('');
    setColor('#059669');
    setNotes('');
    setModalOpen(true);
  };

  const openEdit = (g: FinanceGoal) => {
    setEditing(g);
    setName(g.name);
    setTargetAmount(String(g.targetAmount));
    setCurrentAmount(String(g.currentAmount));
    setTargetDate(g.targetDate || '');
    setColor(g.color || '#059669');
    setNotes(g.notes || '');
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const target = Number(targetAmount);
    if (!name.trim() || !Number.isFinite(target) || target <= 0) return;
    const nowIso = new Date().toISOString();
    onSaveGoal({
      id: editing?.id || generateId(),
      name: name.trim(),
      targetAmount: roundMoney(target),
      currentAmount: roundMoney(Math.max(0, Number(currentAmount) || 0)),
      targetDate,
      color,
      currency: editing?.currency || defaultCurrency,
      notes: notes.trim(),
      contributions: editing?.contributions || [],
      createdAt: editing?.createdAt || nowIso,
      updatedAt: nowIso,
      syncVersion: editing?.syncVersion,
      originDeviceId: editing?.originDeviceId,
    });
    setModalOpen(false);
  };

  const handleAddContribution = (e: React.FormEvent) => {
    e.preventDefault();
    if (!contribGoal) return;
    const amt = Number(contribAmount);
    if (!Number.isFinite(amt) || amt <= 0) return;
    const entry: FinanceGoalContribution = {
      id: generateId(),
      amount: roundMoney(amt),
      date: contribDate || todayISO(),
      accountId: contribAccount || null,
      note: contribNote.trim() || undefined,
    };
    onSaveGoal({
      ...contribGoal,
      currentAmount: roundMoney(contribGoal.currentAmount + entry.amount),
      contributions: [entry, ...(contribGoal.contributions || [])],
      updatedAt: new Date().toISOString(),
    });
    setContribGoal(null);
    setContribAmount('');
    setContribNote('');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            Savings Goals ({goals.length})
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Track emergency funds, tuition, gadgets, or travel targets with contribution history.
          </p>
        </div>
        <motion.button
          whileTap={BUTTON_TAP}
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--color-success)] px-3.5 py-2 text-xs font-medium text-[var(--color-success-fg)] hover:opacity-90 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          New Goal
        </motion.button>
      </div>

      {goals.length === 0 ? (
        <section className="ld-frosted-surface rounded-xl border border-dashed border-[var(--input-border)] bg-[var(--surface-card)] p-10 text-center space-y-2">
          <PiggyBank className="h-8 w-8 mx-auto text-[var(--text-secondary)]" />
          <p className="text-sm font-medium text-[var(--text-primary)]">
            No savings goals yet
          </p>
          <p className="text-xs text-[var(--text-secondary)]">
            Create a target amount and log contributions as you save.
          </p>
        </section>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {goals.map((g) => {
            const pct = g.targetAmount > 0 ? (g.currentAmount / g.targetAmount) * 100 : 0;
            const remaining = Math.max(0, roundMoney(g.targetAmount - g.currentAmount));
            const fmt = (v: number) => formatMoney(v, g.currency, useBangladeshiGrouping);
            return (
              <section
                key={g.id}
                className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-5 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                      {g.name}
                    </h3>
                    <p className="text-[11px] text-[var(--text-secondary)]">
                      {g.targetDate ? `Target: ${g.targetDate}` : 'No target date'}
                      {g.notes ? ` · ${g.notes}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(g)}
                      className="rounded p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] cursor-pointer"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteGoal(g.id)}
                      className="rounded p-1.5 text-[var(--text-secondary)] hover:bg-[var(--color-error-soft)] hover:text-[var(--color-error-text)] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-baseline justify-between text-xs">
                    <span className="ld-glass-num ld-glass-num-sm font-mono tabular-nums font-bold text-[var(--text-primary)]">
                      {fmt(g.currentAmount)}{' '}
                      <span className="font-normal text-[var(--text-secondary)]">/ {fmt(g.targetAmount)}</span>
                    </span>
                    <span className="font-mono tabular-nums text-[var(--color-success-text)] font-semibold">
                      {pct.toFixed(1)}%
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--surface-elevated)]">
                    <div
                      className="h-full rounded-full transition-[width,background-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                      style={{
                        width: `${Math.min(100, pct)}%`,
                        backgroundColor: g.color || 'var(--color-success)',
                      }}
                    />
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    {remaining === 0 ? 'Goal reached!' : `${fmt(remaining)} remaining`}
                  </p>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <span className="text-[11px] text-[var(--text-secondary)]">
                    {g.contributions?.length || 0} logged contribution
                    {(g.contributions?.length || 0) === 1 ? '' : 's'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setContribGoal(g);
                      setContribAmount('');
                      setContribDate(todayISO());
                      setContribNote('');
                      setContribAccount(accounts[0]?.id || '');
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--color-success)] px-2.5 py-1 text-[11px] font-medium text-[var(--color-success-text)] hover:bg-[var(--color-success-soft)] cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />
                    Add Contribution
                  </button>
                </div>

                {g.contributions && g.contributions.length > 0 && (
                  <div className="border-t border-[var(--border-muted)] pt-2 space-y-1 max-h-28 overflow-y-auto">
                    {g.contributions.slice(0, 4).map((c) => (
                      <div key={c.id} className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                        <span>
                          {c.date}
                          {c.note ? ` · ${c.note}` : ''}
                        </span>
                        <span className="font-mono text-[var(--color-success-text)]">
                          +{fmt(c.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Goal Editor Modal */}
      <MotionModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        maxWidthClass="sm:max-w-md"
        ariaLabel="Savings goal"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              {editing ? 'Edit Savings Goal' : 'New Savings Goal'}
            </h3>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
              Goal Name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Emergency Fund, New Laptop"
              className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
                Target ({CURRENCY_META[defaultCurrency].symbol})
              </label>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="1"
                required
                value={targetAmount}
                onChange={(e) => setTargetAmount(e.target.value)}
                className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 font-mono text-xs text-[var(--text-primary)]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
                Already Saved
              </label>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                value={currentAmount}
                onChange={(e) => setCurrentAmount(e.target.value)}
                className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 font-mono text-xs text-[var(--text-primary)]"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
                Target Date (optional)
              </label>
              <input
                type="date"
                min="1900-01-01"
                max="9999-12-31"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value.replace(/^(\d{4})\d+-/, '$1-'))}
                className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
                Color
              </label>
              <ColorPickerField
                value={color}
                onChange={setColor}
                onCommit={setColor}
                presets={ACCOUNT_COLORS.slice(0, 5)}
                inlineWithPresets
                ariaLabel="Savings goal color"
                presetSizeClass="h-5 w-5 rounded-md"
                swatchShapeClass="rounded-md"
                className="pt-1"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
              Notes (optional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-[var(--input-border)] px-3.5 py-2 text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <motion.button
              whileTap={BUTTON_TAP}
              type="submit"
              className="rounded-lg bg-[var(--color-success)] px-4 py-2 text-xs font-medium text-[var(--color-success-fg)] hover:opacity-90 cursor-pointer"
            >
              Save Goal
            </motion.button>
          </div>
        </form>
      </MotionModal>

      {/* Add Contribution Modal */}
      <MotionModal
        open={Boolean(contribGoal)}
        onClose={() => setContribGoal(null)}
        maxWidthClass="sm:max-w-sm"
        ariaLabel="Add goal contribution"
      >
        <form onSubmit={handleAddContribution} className="space-y-3">
          <h3 className="text-base font-semibold text-[var(--text-primary)]">
            Contribute to {contribGoal?.name}
          </h3>
          <div>
            <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
              Amount
            </label>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              required
              value={contribAmount}
              onChange={(e) => setContribAmount(e.target.value)}
              className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 font-mono text-xs text-[var(--text-primary)]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
              Date
            </label>
            <input
              type="date"
              min="1900-01-01"
              max="9999-12-31"
              value={contribDate}
              onChange={(e) => setContribDate(e.target.value.replace(/^(\d{4})\d+-/, '$1-'))}
              className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
            />
          </div>
          {accounts.length > 0 && (
            <div>
              <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
                Reference Account (optional)
              </label>
              <select
                value={contribAccount}
                onChange={(e) => setContribAccount(e.target.value)}
                className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
              >
                <option value="">None</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
              Note (optional)
            </label>
            <input
              type="text"
              value={contribNote}
              onChange={(e) => setContribNote(e.target.value)}
              className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setContribGoal(null)}
              className="rounded-lg border border-[var(--input-border)] px-3.5 py-2 text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <motion.button
              whileTap={BUTTON_TAP}
              type="submit"
              className="rounded-lg bg-[var(--color-success)] px-4 py-2 text-xs font-medium text-[var(--color-success-fg)] hover:opacity-90 cursor-pointer"
            >
              Log Contribution
            </motion.button>
          </div>
        </form>
      </MotionModal>
    </div>
  );
};

// ============================================================
// 4. Recurring Bills & Income View
// ============================================================
interface RecurringBillsViewProps {
  rules: FinanceRecurring[];
  accounts: FinanceAccount[];
  defaultCurrency: CurrencyCode;
  useBangladeshiGrouping: boolean;
  incomeCategories?: string[];
  expenseCategories?: string[];
  onSaveRule: (rule: FinanceRecurring) => void;
  onDeleteRule: (id: string) => void;
  onMarkPaid: (occ: RecurringOccurrence) => void;
}

export const RecurringBillsView: React.FC<RecurringBillsViewProps> = ({
  rules,
  accounts,
  defaultCurrency,
  useBangladeshiGrouping,
  incomeCategories = INCOME_CATEGORIES,
  expenseCategories = EXPENSE_CATEGORIES,
  onSaveRule,
  onDeleteRule,
  onMarkPaid,
}) => {
  const prefersReduced = useReducedMotion();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<FinanceRecurring | null>(null);

  const [title, setTitle] = useState('');
  const [type, setType] = useState<'income' | 'expense'>('expense');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState(expenseCategories[0] || 'Other');
  const [accountId, setAccountId] = useState(accounts[0]?.id || '');
  const [frequency, setFrequency] = useState<FinanceRecurrenceFrequency>('monthly');
  const [interval, setInterval] = useState('1');
  const [startDate, setStartDate] = useState(todayISO());
  const [endDate, setEndDate] = useState('');
  const [reminderDays, setReminderDays] = useState('3');
  const [notes, setNotes] = useState('');

  const upcoming = useMemo(() => {
    const start = new Date();
    start.setDate(start.getDate() - 14);
    const end = new Date();
    end.setDate(end.getDate() + 45);
    const fmtIso = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return getUpcomingRecurringOccurrences(rules, fmtIso(start), fmtIso(end));
  }, [rules]);

  const openNew = () => {
    setEditing(null);
    setTitle('');
    setType('expense');
    setAmount('');
    setCategory(expenseCategories[0] || 'Other');
    setAccountId(accounts[0]?.id || '');
    setFrequency('monthly');
    setInterval('1');
    setStartDate(todayISO());
    setEndDate('');
    setReminderDays('3');
    setNotes('');
    setModalOpen(true);
  };

  const openEdit = (r: FinanceRecurring) => {
    setEditing(r);
    setTitle(r.title);
    setType(r.type);
    setAmount(String(r.amount));
    setCategory(r.category);
    setAccountId(r.accountId);
    setFrequency(r.frequency);
    setInterval(String(r.interval || 1));
    setStartDate(r.startDate);
    setEndDate(r.endDate || '');
    setReminderDays(String(r.reminderDaysBefore ?? 3));
    setNotes(r.notes || '');
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(amount);
    if (!title.trim() || !Number.isFinite(amt) || amt <= 0) return;
    const acc = accounts.find((a) => a.id === accountId);
    const nowIso = new Date().toISOString();
    onSaveRule({
      id: editing?.id || generateId(),
      title: title.trim(),
      type,
      amount: roundMoney(amt),
      currency: acc?.currency || defaultCurrency,
      category,
      accountId: accountId || accounts[0]?.id || '',
      frequency,
      interval: Math.max(1, Math.round(Number(interval) || 1)),
      startDate: startDate || todayISO(),
      endDate: endDate || null,
      reminderDaysBefore: Math.max(0, Math.round(Number(reminderDays) || 0)),
      active: editing?.active ?? true,
      notes: notes.trim(),
      paidOccurrenceKeys: editing?.paidOccurrenceKeys || [],
      createdAt: editing?.createdAt || nowIso,
      updatedAt: nowIso,
      syncVersion: editing?.syncVersion,
      originDeviceId: editing?.originDeviceId,
    });
    setModalOpen(false);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            Recurring Transactions & Bills ({rules.length})
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Mark occurrences paid to log the transaction safely once — guarded against duplicates offline and across sync.
          </p>
        </div>
        <motion.button
          whileTap={BUTTON_TAP}
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-medium text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Recurring
        </motion.button>
      </div>

      {/* Upcoming Occurrences */}
      {upcoming.length > 0 && (
        <section className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-5 space-y-2.5">
          <h3 className="text-xs font-semibold text-[var(--text-primary)]">
            Upcoming & Recent Occurrences
          </h3>
          <div className="divide-y divide-[var(--border-muted)]">
            {upcoming.slice(0, 12).map((occ) => (
              <div
                key={occ.occurrenceKey}
                className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-medium text-[var(--text-primary)]">
                    {occ.recurring.title}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Due {occ.dueDate} · {occ.recurring.category}
                    {occ.isOverdue && (
                      <span className="ml-1.5 font-medium text-[var(--color-error-text)]">
                        Overdue
                      </span>
                    )}
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span
                    className={`font-mono tabular-nums font-semibold ${
                      occ.recurring.type === 'income'
                        ? 'text-[var(--color-success-text)]'
                        : 'text-[var(--color-error-text)]'
                    }`}
                  >
                    {occ.recurring.type === 'income' ? '+' : '-'}
                    {formatMoney(occ.recurring.amount, occ.recurring.currency, useBangladeshiGrouping)}
                  </span>
                  {occ.isPaid ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--color-success-text)]">
                      <Check className="h-3.5 w-3.5" />
                      Paid
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onMarkPaid(occ)}
                      className="rounded-lg border border-[var(--accent-primary)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent-primary)] hover:bg-[var(--accent-primary)]/12 cursor-pointer"
                    >
                      Mark {occ.recurring.type === 'income' ? 'Received' : 'Paid'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Rules List */}
      {rules.length === 0 ? (
        <section className="ld-frosted-surface rounded-xl border border-dashed border-[var(--input-border)] bg-[var(--surface-card)] p-10 text-center space-y-2">
          <Repeat className="h-8 w-8 mx-auto text-[var(--text-secondary)]" />
          <p className="text-sm font-medium text-[var(--text-primary)]">
            No recurring bills or income scheduled
          </p>
          <p className="text-xs text-[var(--text-secondary)]">
            Add rent, internet bills, subscriptions, or monthly salary to track due dates.
          </p>
        </section>
      ) : (
        <div className="ld-frosted-surface divide-y divide-[var(--border-muted)] rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)]">
          {rules.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 p-4 text-xs">
              <div className="min-w-0">
                <p className="font-semibold text-[var(--text-primary)]">
                  {r.title}{' '}
                  {!r.active && (
                    <span className="ml-1 text-[11px] font-normal text-[var(--text-secondary)]">(Paused)</span>
                  )}
                </p>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  {FREQ_LABELS[r.frequency]}
                  {r.interval > 1 ? ` × ${r.interval}` : ''} · starts {r.startDate}
                  {r.endDate ? ` until ${r.endDate}` : ''} · {r.category}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span
                  className={`font-mono tabular-nums font-semibold mr-2 ${
                    r.type === 'income'
                      ? 'text-[var(--color-success-text)]'
                      : 'text-[var(--color-error-text)]'
                  }`}
                >
                  {formatMoney(r.amount, r.currency, useBangladeshiGrouping)}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onSaveRule({ ...r, active: !r.active, updatedAt: new Date().toISOString() })
                  }
                  className="rounded border border-[var(--input-border)] px-2 py-1 text-[11px] text-[var(--text-strong)] cursor-pointer"
                >
                  {r.active ? 'Pause' : 'Resume'}
                </button>
                <button
                  type="button"
                  onClick={() => openEdit(r)}
                  className="rounded p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] cursor-pointer"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteRule(r.id)}
                  className="rounded p-1.5 text-[var(--text-secondary)] hover:bg-[var(--color-error-soft)] hover:text-[var(--color-error-text)] cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <MotionModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        maxWidthClass="sm:max-w-md"
        ariaLabel="Recurring bill or income"
      >
        <form onSubmit={handleSave} className="space-y-3.5">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              {editing ? 'Edit Recurring Rule' : 'New Recurring Bill / Income'}
            </h3>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <LayoutGroup id="recurring-type-switch">
            <div className="ld-frosted-segmented grid grid-cols-2 gap-1 rounded-lg border border-transparent bg-[var(--surface-elevated)] p-1">
              {(['expense', 'income'] as const).map((t) => {
                const active = type === t;
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => {
                      setType(t);
                      setCategory(
                        t === 'income'
                          ? incomeCategories[0] || 'Other Income'
                          : expenseCategories[0] || 'Other'
                      );
                    }}
                    className={`relative rounded-md py-1.5 text-xs font-medium capitalize cursor-pointer transition-colors ${
                      active
                        ? 'text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="recurring-type-thumb"
                        transition={prefersReduced ? { duration: 0 } : SPRING_MORPH}
                        className="ld-frosted-thumb absolute inset-0 rounded-md bg-[var(--surface-card)] shadow-sm"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10">{t}</span>
                  </button>
                );
              })}
            </div>
          </LayoutGroup>
          <div>
            <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
              Title
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Internet Bill, Monthly Salary"
              className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-xs"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
                Amount
              </label>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-xs"
              >
                {(() => {
                  const base = type === 'income' ? incomeCategories : expenseCategories;
                  const opts = category && !base.includes(category) ? [category, ...base] : base;
                  return opts.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ));
                })()}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
                Frequency
              </label>
              <select
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as FinanceRecurrenceFrequency)}
                className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-xs"
              >
                {Object.entries(FREQ_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
                Interval
              </label>
              <input
                type="number"
                inputMode="numeric"
                step={1}
                min="1"
                max="365"
                value={interval}
                onChange={(e) => setInterval(e.target.value)}
                onBlur={() => {
                  const n = Math.round(Number(interval));
                  if (Number.isFinite(n)) setInterval(String(Math.max(1, Math.min(365, n))));
                }}
                className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 font-mono text-xs"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
                Start Date
              </label>
              <input
                type="date"
                min="1900-01-01"
                max="9999-12-31"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value.replace(/^(\d{4})\d+-/, '$1-'))}
                className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
                End Date (optional)
              </label>
              <input
                type="date"
                min="1900-01-01"
                max="9999-12-31"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value.replace(/^(\d{4})\d+-/, '$1-'))}
                className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-xs"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
                Account
              </label>
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-xs"
              >
                {accounts.length === 0 && <option value="">Create account first</option>}
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.currency})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
                Remind Days Before
              </label>
              <input
                type="number"
                inputMode="numeric"
                step={1}
                min="0"
                max="30"
                value={reminderDays}
                onChange={(e) => setReminderDays(e.target.value)}
                onBlur={() => {
                  const n = Math.round(Number(reminderDays));
                  if (Number.isFinite(n)) setReminderDays(String(Math.max(0, Math.min(30, n))));
                }}
                className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 font-mono text-xs"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
              Notes (optional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-xs"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-[var(--input-border)] px-3.5 py-2 text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <motion.button
              whileTap={BUTTON_TAP}
              type="submit"
              className="rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-xs font-medium text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] cursor-pointer"
            >
              Save Rule
            </motion.button>
          </div>
        </form>
      </MotionModal>
    </div>
  );
};

// ============================================================
// 5. Financial Calendar View
// ============================================================
interface FinancialCalendarViewProps {
  rules: FinanceRecurring[];
  transactions: FinanceTransaction[];
  useBangladeshiGrouping: boolean;
  onMarkPaid: (occ: RecurringOccurrence) => void;
}

export const FinancialCalendarView: React.FC<FinancialCalendarViewProps> = ({
  rules,
  transactions,
  useBangladeshiGrouping,
  onMarkPaid,
}) => {
  const [monthKey, setMonthKey] = useState(currentMonthKey());
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  const [year, month] = monthKey.split('-').map(Number);
  const firstDay = new Date(year, (month || 1) - 1, 1);
  const daysInMonth = new Date(year, month || 1, 0).getDate();
  const startWeekday = firstDay.getDay();
  const monthStartIso = `${monthKey}-01`;
  const monthEndIso = `${monthKey}-${String(daysInMonth).padStart(2, '0')}`;
  const today = todayISO();

  const shiftMonth = (delta: -1 | 1) => {
    const d = new Date(year, (month || 1) - 1 + delta, 1);
    setMonthKey(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    setSelectedDay(null);
  };

  const occurrences = useMemo(
    () => getUpcomingRecurringOccurrences(rules, monthStartIso, monthEndIso),
    [rules, monthStartIso, monthEndIso]
  );

  const occByDay = useMemo(() => {
    const map = new Map<string, RecurringOccurrence[]>();
    for (const o of occurrences) {
      const list = map.get(o.dueDate) || [];
      list.push(o);
      map.set(o.dueDate, list);
    }
    return map;
  }, [occurrences]);

  const txByDay = useMemo(() => {
    const map = new Map<string, FinanceTransaction[]>();
    for (const tx of transactions) {
      if (!tx.date.startsWith(monthKey)) continue;
      const list = map.get(tx.date) || [];
      list.push(tx);
      map.set(tx.date, list);
    }
    return map;
  }, [transactions, monthKey]);

  const cells: (number | null)[] = [
    ...Array(startWeekday).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  const selectedOccs = selectedDay ? occByDay.get(selectedDay) || [] : [];
  const selectedTxs = selectedDay ? txByDay.get(selectedDay) || [] : [];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <CalendarIcon className="h-4 w-4 text-[var(--text-secondary)]" />
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            Financial Calendar
          </h2>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => shiftMonth(-1)}
            className="rounded-lg border border-[var(--input-border)] p-1.5 cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-[130px] text-center text-xs font-semibold text-[var(--text-primary)]">
            {formatMonthLabel(monthKey)}
          </span>
          <button
            type="button"
            onClick={() => shiftMonth(1)}
            className="rounded-lg border border-[var(--input-border)] p-1.5 cursor-pointer"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <section className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-3 sm:p-4">
        <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-[var(--text-secondary)] pb-2">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
            <div key={d}>{d}</div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {cells.map((day, idx) => {
            if (!day) return <div key={`empty-${idx}`} className="min-h-[64px]" />;
            const iso = `${monthKey}-${String(day).padStart(2, '0')}`;
            const dayOccs = occByDay.get(iso) || [];
            const dayTxs = txByDay.get(iso) || [];
            const isToday = iso === today;
            return (
              <button
                key={iso}
                type="button"
                onClick={() => setSelectedDay(iso)}
                className={`min-h-[64px] rounded-lg border p-1.5 text-left transition-colors cursor-pointer ${
                  isToday
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/15'
                    : 'border-[var(--border-muted)] hover:bg-[var(--surface-hover)]'
                }`}
              >
                <div className={`font-mono text-[11px] font-medium ${isToday ? 'text-[var(--accent-primary)]' : 'text-[var(--text-strong)]'}`}>
                  {day}
                </div>
                <div className="mt-1 space-y-0.5">
                  {dayOccs.slice(0, 2).map((o) => (
                    <div
                      key={o.occurrenceKey}
                      className={`truncate rounded px-1 py-0.5 text-[9px] font-medium ${
                        o.isPaid
                          ? 'bg-[var(--color-success-soft)] text-[var(--color-success-text)]'
                          : o.recurring.type === 'income'
                          ? 'bg-[var(--accent-primary)]/20 text-[var(--accent-primary)]'
                          : 'bg-[var(--accent-highlight)]/20 text-[var(--accent-highlight-text)]'
                      }`}
                    >
                      {o.recurring.title}
                    </div>
                  ))}
                  {dayTxs.length > 0 && (
                    <div className="text-[9px] text-[var(--text-secondary)] truncate">
                      {dayTxs.length} txn{dayTxs.length === 1 ? '' : 's'}
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <MotionModal
        open={Boolean(selectedDay)}
        onClose={() => setSelectedDay(null)}
        maxWidthClass="sm:max-w-md"
        ariaLabel="Day financial details"
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              {selectedDay}
            </h3>
            <button
              type="button"
              onClick={() => setSelectedDay(null)}
              className="rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {selectedOccs.length === 0 && selectedTxs.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)] py-4 text-center">
              No scheduled bills or recorded transactions on this date.
            </p>
          ) : (
            <div className="space-y-3">
              {selectedOccs.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-[var(--text-strong)]">
                    Scheduled Recurring
                  </p>
                  {selectedOccs.map((o) => (
                    <div
                      key={o.occurrenceKey}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-muted)] px-3 py-2 text-xs"
                    >
                      <div>
                        <p className="font-medium text-[var(--text-primary)]">
                          {o.recurring.title}
                        </p>
                        <p className="text-[11px] text-[var(--text-secondary)]">{o.recurring.category}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold">
                          {formatMoney(o.recurring.amount, o.recurring.currency, useBangladeshiGrouping)}
                        </span>
                        {o.isPaid ? (
                          <span className="text-[11px] text-[var(--color-success-text)]">Paid</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onMarkPaid(o)}
                            className="rounded border border-[var(--accent-primary)] px-2 py-0.5 text-[11px] text-[var(--accent-primary)] cursor-pointer"
                          >
                            Mark Paid
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {selectedTxs.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-[var(--text-strong)]">
                    Recorded Transactions
                  </p>
                  {selectedTxs.map((tx) => (
                    <div
                      key={tx.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-muted)] px-3 py-2 text-xs"
                    >
                      <div>
                        <p className="font-medium text-[var(--text-primary)]">{tx.title}</p>
                        <p className="text-[11px] text-[var(--text-secondary)] capitalize">
                          {tx.type} · {tx.category}
                        </p>
                      </div>
                      <span
                        className={`font-mono font-semibold ${
                          tx.type === 'income' || tx.type === 'refund'
                            ? 'text-[var(--color-success-text)]'
                            : tx.type === 'expense'
                            ? 'text-[var(--color-error-text)]'
                            : 'text-[var(--text-strong)]'
                        }`}
                      >
                        {formatMoney(tx.amount, tx.currency, useBangladeshiGrouping)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </MotionModal>
    </div>
  );
};
