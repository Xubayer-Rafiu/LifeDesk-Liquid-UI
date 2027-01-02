import React, { Suspense, lazy, useMemo, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'motion/react';
import { RightDrawer } from '../common/RightDrawer';
import { AnimatedSwitch } from '../common/AnimatedSwitch';
import {
  ArrowDown,
  ArrowDownLeft,
  ArrowUp,
  ArrowUpRight,
  BarChart3,
  Calendar as CalendarIcon,
  Check,
  Copy,
  Download,
  Edit3,
  LayoutGrid,
  List,
  PiggyBank,
  Plus,
  Repeat,
  RotateCcw,
  Search,
  Settings2,
  SlidersHorizontal,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import {
  AppSettings,
  CurrencyCode,
  DEFAULT_FINANCE_WIDGETS,
  EXPENSE_CATEGORIES,
  FinanceAccount,
  FinanceBudget,
  FinanceGoal,
  FinanceRecurring,
  FinanceSettings,
  FinanceTransaction,
  FinanceTransactionType,
  FinanceWidgetId,
  INCOME_CATEGORIES,
} from '../../types';
import { generateId } from '../../lib/db';
import { downloadTextFile } from '../../lib/export';
import {
  ALL_ACCOUNTS_SCOPE_ID,
  CURRENCY_META,
  DateRangePreset,
  RecurringOccurrence,
  computeAccountBalance,
  computeFinanceSummary,
  computeMonthlyCategorySpent,
  computeMonthlyTrend,
  currentMonthKey,
  filterTransactionsByDateRange,
  formatMoney,
  formatTransactionAccountLabel,
  getDateRangeBounds,
  getUpcomingRecurringOccurrences,
  isAllAccountsScope,
  todayISO,
  transactionsToCSV,
} from '../../lib/finance';
import { TransactionModal } from './TransactionModal';
const MoneyAnalytics = lazy(() =>
  import('./MoneyAnalytics').then((m) => ({ default: m.MoneyAnalytics }))
);
const IncomeVsExpensesChart = lazy(() =>
  import('./MoneyOverviewCharts').then((m) => ({ default: m.IncomeVsExpensesChart }))
);
const SpendingByCategoryChart = lazy(() =>
  import('./MoneyOverviewCharts').then((m) => ({ default: m.SpendingByCategoryChart }))
);
import {
  AccountsView,
  BudgetsView,
  FinancialCalendarView,
  RecurringBillsView,
  SavingsGoalsView,
} from './MoneySubViews';
import { MotionModal } from '../common/MotionModal';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { BUTTON_TAP, VIEW_EXIT_TRANSITION, VIEW_TRANSITION } from '../../lib/motion';
import { SPRING_MORPH, SPRING_TACTILE } from '../../motion/springs';
import { useWidgetLayout } from '../../hooks/useWidgetLayout';
import {
  EditableWidgetCard,
  WidgetLayoutToolbar,
} from '../common/WidgetLayoutControls';

type MoneyTab =
  | 'overview'
  | 'transactions'
  | 'accounts'
  | 'budgets'
  | 'goals'
  | 'recurring'
  | 'calendar'
  | 'reports';

const TABS: { id: MoneyTab; label: string; icon: React.ReactNode }[] = [
  { id: 'overview', label: 'Overview', icon: <LayoutGrid className="h-3.5 w-3.5" /> },
  { id: 'transactions', label: 'Transactions', icon: <List className="h-3.5 w-3.5" /> },
  { id: 'accounts', label: 'Accounts', icon: <Wallet className="h-3.5 w-3.5" /> },
  { id: 'budgets', label: 'Budgets', icon: <SlidersHorizontal className="h-3.5 w-3.5" /> },
  { id: 'goals', label: 'Goals', icon: <PiggyBank className="h-3.5 w-3.5" /> },
  { id: 'recurring', label: 'Recurring', icon: <Repeat className="h-3.5 w-3.5" /> },
  { id: 'calendar', label: 'Calendar', icon: <CalendarIcon className="h-3.5 w-3.5" /> },
  { id: 'reports', label: 'Reports', icon: <BarChart3 className="h-3.5 w-3.5" /> },
];

const RANGE_OPTIONS: { id: DateRangePreset; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: 'this_week', label: 'This Week' },
  { id: 'last_week', label: 'Last Week' },
  { id: 'this_month', label: 'This Month' },
  { id: 'last_month', label: 'Last Month' },
  { id: 'this_year', label: 'This Year' },
  { id: 'last_year', label: 'Last Year' },
  { id: 'all_time', label: 'All Time' },
  { id: 'custom', label: 'Custom Range' },
];

const PIE_COLORS = [
  'var(--accent-primary)',
  'var(--accent-secondary)',
  'var(--accent-highlight)',
  'var(--color-success)',
  'var(--color-error)',
  'var(--text-secondary)',
];

interface MoneyManagementModuleProps {
  settings: AppSettings;
  isDarkActive: boolean;
  accounts: FinanceAccount[];
  transactions: FinanceTransaction[];
  budgets: FinanceBudget[];
  goals: FinanceGoal[];
  recurring: FinanceRecurring[];
  onUpdateFinanceSettings: (next: FinanceSettings) => void;
  onSaveAccount: (account: FinanceAccount) => void;
  onDeleteAccount: (id: string) => void;
  onSaveTransaction: (tx: FinanceTransaction) => void;
  onDeleteTransaction: (id: string) => void;
  onBulkCategorize: (ids: string[], category: string) => void;
  onSaveBudget: (budget: FinanceBudget) => void;
  onDeleteBudget: (id: string) => void;
  onSaveGoal: (goal: FinanceGoal) => void;
  onDeleteGoal: (id: string) => void;
  onSaveRecurring: (rule: FinanceRecurring) => void;
  onDeleteRecurring: (id: string) => void;
  onMarkRecurringPaid: (occ: RecurringOccurrence) => void;
}

export const MoneyManagementModule: React.FC<MoneyManagementModuleProps> = React.memo(({
  settings,
  isDarkActive,
  accounts,
  transactions,
  budgets,
  goals,
  recurring,
  onUpdateFinanceSettings,
  onSaveAccount,
  onDeleteAccount,
  onSaveTransaction,
  onDeleteTransaction,
  onBulkCategorize,
  onSaveBudget,
  onDeleteBudget,
  onSaveGoal,
  onDeleteGoal,
  onSaveRecurring,
  onDeleteRecurring,
  onMarkRecurringPaid,
}) => {
  const prefersReduced = useReducedMotion();
  const financeSettings: FinanceSettings = settings.finance || {
    defaultCurrency: 'BDT',
    useBangladeshiNumberFormat: true,
    includedBalanceAccountIds: null,
    defaultDateRange: 'this_month',
    incomeCategories: [...INCOME_CATEGORIES],
    expenseCategories: [...EXPENSE_CATEGORIES],
    widgets: DEFAULT_FINANCE_WIDGETS,
  };
  const currency = financeSettings.defaultCurrency || 'BDT';
  const useBD = financeSettings.useBangladeshiNumberFormat ?? true;
  const fmt = (v: number, cur: CurrencyCode = currency) => formatMoney(v, cur, useBD);
  const incomeCategories = useMemo(
    () =>
      financeSettings.incomeCategories?.length
        ? financeSettings.incomeCategories
        : [...INCOME_CATEGORIES],
    [financeSettings.incomeCategories]
  );
  const expenseCategories = useMemo(
    () =>
      financeSettings.expenseCategories?.length
        ? financeSettings.expenseCategories
        : [...EXPENSE_CATEGORIES],
    [financeSettings.expenseCategories]
  );

  const [activeTab, setActiveTab] = useState<MoneyTab>('overview');
  const [datePreset, setDatePreset] = useState<DateRangePreset>(
    financeSettings.defaultDateRange || 'this_month'
  );
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  // Custom Category Manager state
  const [catManagerType, setCatManagerType] = useState<'expense' | 'income'>('expense');
  const [newCategoryName, setNewCategoryName] = useState('');
  const [renamingCategory, setRenamingCategory] = useState<{ oldName: string; newName: string } | null>(null);
  const [deletingCategory, setDeletingCategory] = useState<{
    kind: 'expense' | 'income';
    name: string;
    usageCount: number;
    reassignTo: string;
  } | null>(null);

  // Modals
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [txModalType, setTxModalType] = useState<FinanceTransactionType>('expense');
  const [editingTx, setEditingTx] = useState<FinanceTransaction | null>(null);
  const [deleteTxTarget, setDeleteTxTarget] = useState<FinanceTransaction | null>(null);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [noAccountWarning, setNoAccountWarning] = useState(false);

  // Transactions filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [accountFilter, setAccountFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc'>('date_desc');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [visibleTxLimit, setVisibleTxLimit] = useState<number>(100);
  const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const [bulkCat, setBulkCat] = useState<string>(
    financeSettings.expenseCategories?.[0] || EXPENSE_CATEGORIES[0]
  );

  const bounds = useMemo(
    () => getDateRangeBounds(datePreset, customStart, customEnd),
    [datePreset, customStart, customEnd]
  );

  const rangeTxs = useMemo(
    () => filterTransactionsByDateRange(transactions, bounds.start, bounds.end),
    [transactions, bounds.start, bounds.end]
  );

  const summary = useMemo(
    () =>
      computeFinanceSummary(
        accounts,
        transactions,
        rangeTxs,
        financeSettings.includedBalanceAccountIds,
        currency
      ),
    [accounts, transactions, rangeTxs, financeSettings.includedBalanceAccountIds, currency]
  );

  const thisMonth = currentMonthKey();
  const trend = useMemo(() => computeMonthlyTrend(transactions, currency, 6), [transactions, currency]);
  const catSpent = useMemo(
    () => computeMonthlyCategorySpent(transactions, thisMonth, currency),
    [transactions, thisMonth, currency]
  );
  const catPie = useMemo(
    () =>
      Object.entries(catSpent)
        .filter(([, v]) => v > 0)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
        .map(([name, value]) => ({ name, value })),
    [catSpent]
  );
  const upcomingBills = useMemo(() => {
    const end = new Date();
    end.setDate(end.getDate() + 30);
    const endIso = `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, '0')}-${String(end.getDate()).padStart(2, '0')}`;
    return getUpcomingRecurringOccurrences(recurring, todayISO(), endIso)
      .filter((o) => !o.isPaid)
      .slice(0, 5);
  }, [recurring]);

  const monthBudgets = useMemo(
    () => budgets.filter((b) => b.monthKey === thisMonth && b.currency === currency),
    [budgets, thisMonth, currency]
  );
  const overallBudget = monthBudgets.find((b) => b.category === '__overall__') || null;
  const totalMonthSpent = useMemo(
    () => Object.values(catSpent).reduce((s, v) => s + v, 0),
    [catSpent]
  );

  const accountMap = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);

  const filteredTxs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = rangeTxs.filter((tx) => {
      if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
      if (categoryFilter !== 'all' && tx.category !== categoryFilter) return false;
      if (accountFilter !== 'all') {
        if (accountFilter === ALL_ACCOUNTS_SCOPE_ID) {
          if (!isAllAccountsScope(tx.accountId)) return false;
        } else if (tx.accountId !== accountFilter && tx.toAccountId !== accountFilter) {
          return false;
        }
      }
      if (q) {
        const hay = `${tx.title} ${tx.category} ${tx.notes || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return [...list].sort((a, b) => {
      if (sortBy === 'date_desc') return b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt);
      if (sortBy === 'date_asc') return a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt);
      if (sortBy === 'amount_desc') return b.amount - a.amount;
      return a.amount - b.amount;
    });
  }, [rangeTxs, typeFilter, categoryFilter, accountFilter, searchQuery, sortBy]);

  const allCategories = useMemo(
    () =>
      Array.from(
        new Set([
          ...incomeCategories,
          ...expenseCategories,
          ...transactions.map((t) => t.category).filter(Boolean),
          'Uncategorized',
          'Transfer',
          'Balance Adjustment',
        ])
      ),
    [incomeCategories, expenseCategories, transactions]
  );

  const addCategory = (kind: 'expense' | 'income', name: string): { ok: boolean; error?: string } => {
    const trimmed = name.trim();
    if (!trimmed) return { ok: false, error: 'Enter a category name.' };
    const key = kind === 'income' ? 'incomeCategories' : 'expenseCategories';
    const list = kind === 'income' ? incomeCategories : expenseCategories;
    if (list.some((c) => c.toLowerCase() === trimmed.toLowerCase())) {
      return { ok: false, error: 'Category already exists.' };
    }
    onUpdateFinanceSettings({
      ...financeSettings,
      [key]: [...list, trimmed],
    });
    return { ok: true };
  };

  const renameCategory = (
    kind: 'expense' | 'income',
    oldName: string,
    newName: string
  ): { ok: boolean; error?: string } => {
    const trimmed = newName.trim();
    if (!trimmed) return { ok: false, error: 'Name cannot be empty.' };
    if (trimmed === oldName) return { ok: true };
    const key = kind === 'income' ? 'incomeCategories' : 'expenseCategories';
    const list = kind === 'income' ? incomeCategories : expenseCategories;
    if (list.some((c) => c !== oldName && c.toLowerCase() === trimmed.toLowerCase())) {
      return { ok: false, error: 'Category already exists.' };
    }
    onUpdateFinanceSettings({
      ...financeSettings,
      [key]: list.map((c) => (c === oldName ? trimmed : c)),
    });
    // Preserve historical integrity by updating matching transactions
    const affected = transactions.filter((t) => t.category === oldName);
    if (affected.length > 0) {
      onBulkCategorize(
        affected.map((t) => t.id),
        trimmed
      );
    }
    return { ok: true };
  };

  const handleAddCategory = () => {
    const res = addCategory(catManagerType, newCategoryName);
    if (res.ok) setNewCategoryName('');
  };

  const handleCommitRenameCategory = () => {
    if (!renamingCategory) return;
    renameCategory(catManagerType, renamingCategory.oldName, renamingCategory.newName);
    setRenamingCategory(null);
  };

  const handleRequestDeleteCategory = (kind: 'expense' | 'income', name: string) => {
    const list = kind === 'income' ? incomeCategories : expenseCategories;
    const usageCount = transactions.filter((t) => t.category === name).length;
    const fallback = list.find((c) => c !== name) || 'Uncategorized';
    if (usageCount === 0) {
      const key = kind === 'income' ? 'incomeCategories' : 'expenseCategories';
      onUpdateFinanceSettings({
        ...financeSettings,
        [key]: list.filter((c) => c !== name),
      });
      return;
    }
    setDeletingCategory({ kind, name, usageCount, reassignTo: fallback });
  };

  const handleConfirmDeleteCategory = () => {
    if (!deletingCategory) return;
    const { kind, name, reassignTo } = deletingCategory;
    const affected = transactions.filter((t) => t.category === name);
    if (affected.length > 0) {
      onBulkCategorize(
        affected.map((t) => t.id),
        reassignTo || 'Uncategorized'
      );
    }
    const key = kind === 'income' ? 'incomeCategories' : 'expenseCategories';
    const list = kind === 'income' ? incomeCategories : expenseCategories;
    onUpdateFinanceSettings({
      ...financeSettings,
      [key]: list.filter((c) => c !== name),
    });
    setDeletingCategory(null);
  };

  const openAddTx = (type: FinanceTransactionType) => {
    if (accounts.length === 0) {
      setNoAccountWarning(true);
      setActiveTab('accounts');
      return;
    }
    setNoAccountWarning(false);
    setEditingTx(null);
    setTxModalType(type);
    setTxModalOpen(true);
  };

  const handleDuplicateTx = (tx: FinanceTransaction) => {
    const nowIso = new Date().toISOString();
    onSaveTransaction({
      ...tx,
      id: generateId(),
      date: todayISO(),
      recurringId: null,
      recurringOccurrenceKey: null,
      createdAt: nowIso,
      updatedAt: nowIso,
      syncVersion: undefined,
      originDeviceId: undefined,
    });
  };

  const handleExportCSV = () => {
    const csv = transactionsToCSV(filteredTxs, accounts);
    downloadTextFile(`lifedesk-transactions-${todayISO()}.csv`, csv, 'text/csv;charset=utf-8');
  };

  const widgets = financeSettings.widgets?.length ? financeSettings.widgets : DEFAULT_FINANCE_WIDGETS;

  const widgetLayout = useWidgetLayout({
    widgets,
    defaultWidgets: DEFAULT_FINANCE_WIDGETS,
    onChangeWidgets: (next) =>
      onUpdateFinanceSettings({
        ...financeSettings,
        widgets: next,
      }),
    dragMimeType: 'application/x-lifedesk-finance-widget',
  });
  const {
    enabledWidgets: enabledMoneyWidgets,
    hiddenWidgets: hiddenMoneyWidgets,
    isEditing: isEditingWidgets,
    setIsEditing: setIsEditingWidgets,
    showAddWidgets: showAddMoneyWidgets,
    setShowAddWidgets: setShowAddMoneyWidgets,
    layoutSavedToast: moneyLayoutSavedToast,
    dragSource: moneyDragSource,
    dragOverTarget: moneyDragOverTarget,
    setDragOverTarget: setMoneyDragOverTarget,
    dragSourceRef: moneyDragSourceRef,
    addWidgetsWrapRef: moneyAddWidgetsWrapRef,
    hideWidget: hideMoneyWidget,
    showWidget: showMoneyWidget,
    moveWidgetByOffset: moveMoneyWidgetByOffset,
    moveWidgetToTarget: moveMoneyWidgetToTarget,
    restoreDefaultLayout: restoreDefaultMoneyLayout,
    handleEnterEdit: handleEnterMoneyEdit,
    handleSaveAndExitEdit: handleSaveAndExitMoneyEdit,
    clearDragState: clearMoneyDragState,
    beginDrag: beginMoneyDrag,
    handleDropOnTarget: handleMoneyDropOnTarget,
  } = widgetLayout;

  const axisColor = 'var(--text-secondary)';
  const gridColor = 'var(--border-muted)';
  const tooltipStyle = {
    backgroundColor: 'var(--surface-card)',
    border: '1px solid var(--border-muted)',
    borderRadius: '0.5rem',
    fontSize: '12px',
    color: 'var(--text-primary)',
  };

  const renderOverviewWidget = (id: FinanceWidgetId) => {
    switch (id) {
      case 'summary':
        return (
          <div key={id} className="space-y-3">
            {/* Actual Current Balance — distinctly separated from period cash flow */}
            <section className="ld-frosted-surface rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--surface-card)] p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--accent-secondary)]">
                  <Wallet className="h-4 w-4" />
                  Actual Current Balance (All Included Accounts)
                </div>
                <p className="ld-glass-num ld-glass-num-md mt-1.5 font-mono tabular-nums text-3xl font-bold text-[var(--text-primary)]">
                  {fmt(summary.currentBalance)}
                </p>
                <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                  Opening balance {fmt(summary.openingBalances)} + lifetime net activity · Transfers excluded from period inflow/outflow
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-[var(--text-secondary)]">
                  {accounts.filter((a) => a.includeInBalance).length} of {accounts.length} accounts included
                </span>
              </div>
            </section>

            {/* Period Cash Flow Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Card 1 — Cash In (Total Received for selected period) */}
              <section className="ld-frosted-surface rounded-xl border border-[var(--color-success-border)] bg-[var(--surface-card)] p-5">
                <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                  <span>Cash In · Period Total Received</span>
                  <ArrowDownLeft className="h-4 w-4 text-[var(--color-success-text)]" />
                </div>
                <p className="ld-glass-num ld-glass-num-md mt-2 font-mono tabular-nums text-2xl font-bold text-[var(--color-success-text)]">
                  {fmt(summary.totalReceived)}
                </p>
                <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                  {RANGE_OPTIONS.find((r) => r.id === datePreset)?.label}
                </p>
              </section>

              {/* Card 2 — Cash Out (Total Spent for selected period) */}
              <section className="ld-frosted-surface rounded-xl border border-[var(--color-error-border)] bg-[var(--surface-card)] p-5">
                <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                  <span>Cash Out · Period Total Spent</span>
                  <ArrowUpRight className="h-4 w-4 text-[var(--color-error-text)]" />
                </div>
                <p className="ld-glass-num ld-glass-num-md mt-2 font-mono tabular-nums text-2xl font-bold text-[var(--color-error-text)]">
                  {fmt(summary.totalSpent)}
                </p>
                <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                  Period net flow:{' '}
                  <span className="font-mono font-medium">
                    {summary.netCashFlow >= 0 ? '+' : ''}
                    {fmt(summary.netCashFlow)}
                  </span>
                </p>
              </section>
            </div>
            {summary.mixedCurrencyWarning && (
              <p className="text-[11px] text-[var(--accent-highlight-text)]">
                Multiple currencies detected across your accounts. Totals above reflect {currency} only (no automatic exchange-rate conversion is applied).
              </p>
            )}
          </div>
        );

      case 'incomeVsExpense':
        return (
          <section
            key={id}
            className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-5"
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Income vs Expenses (6 Months)
              </h3>
              <button
                type="button"
                onClick={() => setActiveTab('reports')}
                className="text-xs font-medium text-[var(--accent-secondary)] hover:underline cursor-pointer"
              >
                Full Reports
              </button>
            </div>
            {transactions.length === 0 ? (
              <p className="py-10 text-center text-xs text-[var(--text-secondary)]">
                Record income or expenses to compare monthly cash flow.
              </p>
            ) : (
              <div className="h-56 w-full">
                <Suspense fallback={<div className="h-full w-full rounded-lg bg-[var(--surface-elevated)]/40" />}>
                  <IncomeVsExpensesChart
                    data={trend}
                    gridColor={gridColor}
                    axisColor={axisColor}
                    tooltipStyle={tooltipStyle}
                    formatValue={fmt}
                  />
                </Suspense>
              </div>
            )}
          </section>
        );

      case 'budgets':
        return (
          <section
            key={id}
            className="ld-frosted-surface flex-1 rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Monthly Budget Overview
              </h3>
              <button
                type="button"
                onClick={() => setActiveTab('budgets')}
                className="text-xs font-medium text-[var(--accent-secondary)] hover:underline cursor-pointer"
              >
                Manage Budgets
              </button>
            </div>
            {overallBudget ? (
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-[var(--text-secondary)]">Overall Limit</span>
                  <span className="font-mono tabular-nums font-semibold">
                    {fmt(totalMonthSpent)} / {fmt(overallBudget.limitAmount)}
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--surface-elevated)]">
                  <div
                    className={`h-full rounded-full ${
                      totalMonthSpent > overallBudget.limitAmount
                        ? 'bg-[var(--color-error)]'
                        : totalMonthSpent / overallBudget.limitAmount >=
                          overallBudget.alertThresholdPercent / 100
                        ? 'bg-[var(--color-warning)]'
                        : 'bg-[var(--accent-primary)]'
                    }`}
                    style={{
                      width: `${Math.min(100, (totalMonthSpent / overallBudget.limitAmount) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            ) : (
              <p className="text-xs text-[var(--text-secondary)]">
                Spent this month: <span className="font-mono font-semibold text-[var(--text-primary)]">{fmt(totalMonthSpent)}</span>. Set an overall or category limit in Budgets.
              </p>
            )}
          </section>
        );

      case 'spendingByCategory':
        return (
          <section
            key={id}
            className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-5"
          >
            <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-3">
              Spending by Category (This Month)
            </h3>
            {catPie.length === 0 ? (
              <p className="py-10 text-center text-xs text-[var(--text-secondary)]">
                No expenses recorded this month yet.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
                <div className="h-48 w-full">
                  <Suspense fallback={<div className="h-full w-full rounded-lg bg-[var(--surface-elevated)]/40" />}>
                    <SpendingByCategoryChart
                      data={catPie}
                      colors={PIE_COLORS}
                      tooltipStyle={tooltipStyle}
                      formatValue={fmt}
                    />
                  </Suspense>
                </div>
                <div className="space-y-2 text-xs">
                  {catPie.map((item, idx) => (
                    <div key={item.name} className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          className="h-2.5 w-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                        />
                        <span className="truncate text-[var(--text-strong)]">
                          {item.name}
                        </span>
                      </span>
                      <span className="font-mono tabular-nums font-medium text-[var(--text-primary)]">
                        {fmt(item.value)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        );

      case 'upcomingBills':
        return (
          <section
            key={id}
            className="ld-frosted-surface flex-1 rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-5 space-y-2.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Upcoming Bills & Recurring
              </h3>
              <button
                type="button"
                onClick={() => setActiveTab('recurring')}
                className="text-xs font-medium text-[var(--accent-secondary)] hover:underline cursor-pointer"
              >
                View All
              </button>
            </div>
            {upcomingBills.length === 0 ? (
              <p className="py-4 text-center text-xs text-[var(--text-secondary)]">
                No unpaid recurring bills in the next 30 days.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-muted)]">
                {upcomingBills.map((o) => (
                  <div key={o.occurrenceKey} className="flex items-center justify-between gap-3 py-2 text-xs">
                    <div>
                      <p className="font-medium text-[var(--text-primary)]">
                        {o.recurring.title}
                      </p>
                      <p className="text-[11px] text-[var(--text-secondary)]">Due {o.dueDate}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold">
                        {fmt(o.recurring.amount, o.recurring.currency)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onMarkRecurringPaid(o)}
                        className="rounded border border-[var(--accent-primary)] px-2 py-0.5 text-[11px] text-[var(--accent-primary)] hover:bg-[var(--accent-primary)]/12 cursor-pointer"
                      >
                        Mark Paid
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        );

      case 'savingsGoals':
        return (
          <section
            key={id}
            className="ld-frosted-surface flex-1 rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Savings Goals
              </h3>
              <button
                type="button"
                onClick={() => setActiveTab('goals')}
                className="text-xs font-medium text-[var(--accent-secondary)] hover:underline cursor-pointer"
              >
                Manage Goals
              </button>
            </div>
            {goals.length === 0 ? (
              <p className="py-4 text-center text-xs text-[var(--text-secondary)]">
                No savings goals created yet.
              </p>
            ) : (
              <div className="space-y-3">
                {goals.slice(0, 4).map((g) => {
                  const pct = g.targetAmount > 0 ? (g.currentAmount / g.targetAmount) * 100 : 0;
                  return (
                    <div key={g.id} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium text-[var(--text-primary)]">
                          {g.name}
                        </span>
                        <span className="font-mono tabular-nums text-[11px] text-[var(--text-secondary)]">
                          {fmt(g.currentAmount, g.currency)} / {fmt(g.targetAmount, g.currency)}
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-elevated)]">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${Math.min(100, pct)}%`, backgroundColor: g.color || 'var(--color-success)' }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        );

      case 'recentTransactions':
        return (
          <section
            key={id}
            className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-5 space-y-2.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Recent Transactions
              </h3>
              <button
                type="button"
                onClick={() => setActiveTab('transactions')}
                className="text-xs font-medium text-[var(--accent-secondary)] hover:underline cursor-pointer"
              >
                All Transactions
              </button>
            </div>
            {transactions.length === 0 ? (
              <p className="py-6 text-center text-xs text-[var(--text-secondary)]">
                No transactions recorded yet. Add an account, then record income or expenses.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-muted)]">
                {[...transactions]
                  .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
                  .slice(0, 6)
                  .map((tx) => {
                    const accountLabel = formatTransactionAccountLabel(tx.accountId, accountMap);
                    return (
                      <div key={tx.id} className="flex items-center justify-between gap-3 py-2 text-xs">
                        <div className="min-w-0">
                          <p className="truncate font-medium text-[var(--text-primary)]">
                            {tx.title}
                          </p>
                          <p className="text-[11px] text-[var(--text-secondary)] truncate">
                            {tx.date} · {tx.category} · {accountLabel}
                          </p>
                        </div>
                        <span
                          className={`font-mono tabular-nums font-semibold shrink-0 ${
                            tx.type === 'income' || tx.type === 'refund'
                              ? 'text-[var(--color-success-text)]'
                              : tx.type === 'expense'
                              ? 'text-[var(--color-error-text)]'
                              : 'text-[var(--text-strong)]'
                          }`}
                        >
                          {tx.type === 'expense' || (tx.type === 'adjustment' && tx.adjustmentDirection === 'subtract')
                            ? '-'
                            : tx.type === 'transfer'
                            ? ''
                            : '+'}
                          {fmt(tx.amount, tx.currency)}
                        </span>
                      </div>
                    );
                  })}
              </div>
            )}
          </section>
        );

      case 'insights': {
        const top = catPie[0];
        const thisMo = trend[trend.length - 1];
        const prevMo = trend[trend.length - 2];
        return (
          <section
            key={id}
            className="ld-frosted-surface flex-1 rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-5 space-y-2"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Financial Insights & Reports
              </h3>
              <button
                type="button"
                onClick={() => setActiveTab('reports')}
                className="text-xs font-medium text-[var(--accent-secondary)] hover:underline cursor-pointer"
              >
                Open Analytics
              </button>
            </div>
            {transactions.length === 0 ? (
              <p className="text-xs text-[var(--text-secondary)]">
                Insights are computed strictly from your recorded local transactions.
              </p>
            ) : (
              <ul className="space-y-1 text-xs text-[var(--text-strong)]">
                <li>
                  • Active accounts:{' '}
                  <strong className="font-mono">{accounts.length}</strong> ({accounts.filter((a) => a.includeInBalance).length} included in Current Balance).
                </li>
                {top && (
                  <li>
                    • Highest spending category this month: <strong>{top.name}</strong> (
                    <span className="font-mono">{fmt(top.value)}</span>).
                  </li>
                )}
                {thisMo && prevMo && (
                  <li>
                    • Spending vs last month:{' '}
                    <span className="font-mono">
                      {thisMo.expense - prevMo.expense >= 0 ? '+' : ''}
                      {fmt(thisMo.expense - prevMo.expense)}
                    </span>
                    .
                  </li>
                )}
              </ul>
            )}
          </section>
        );
      }
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 pb-12">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight text-[var(--text-primary)]">
            Money Management
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Local-first personal finance in {currency} ({CURRENCY_META[currency].symbol}) · Strictly private on this device
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <motion.button
            whileTap={prefersReduced ? undefined : BUTTON_TAP}
            type="button"
            onClick={() => openAddTx('income')}
            className="ld-glass-semantic inline-flex min-h-[40px] sm:min-h-[36px] items-center gap-1.5 rounded-lg bg-[var(--color-success)] px-3.5 py-1.5 text-xs font-semibold text-[var(--color-success-fg)] hover:opacity-90 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Cash
          </motion.button>
          <motion.button
            whileTap={prefersReduced ? undefined : BUTTON_TAP}
            type="button"
            onClick={() => openAddTx('expense')}
            className="ld-glass-semantic inline-flex min-h-[40px] sm:min-h-[36px] items-center gap-1.5 rounded-lg bg-[var(--color-error)] px-3.5 py-1.5 text-xs font-semibold text-[var(--color-error-fg)] hover:opacity-90 cursor-pointer"
          >
            <ArrowUpRight className="h-3.5 w-3.5" />
            Remove Cash
          </motion.button>
          <button
            type="button"
            onClick={() => setSettingsModalOpen(true)}
            aria-label="Options"
            className="ld-frosted-control inline-flex min-h-[40px] min-w-[40px] sm:min-h-[36px] sm:min-w-0 items-center justify-center gap-1.5 rounded-lg border border-[var(--input-border)] bg-[var(--surface-card)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-strong)] hover:bg-[var(--surface-hover)] cursor-pointer"
            title="Money settings & overview layout"
          >
            <Settings2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Options</span>
          </button>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <LayoutGroup id="money-main-tabs">
        <motion.div
          layoutScroll
          className="flex items-center gap-1 overflow-x-auto pb-1 border-b border-[var(--border-muted)]"
        >
          {TABS.map((t) => {
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`relative inline-flex items-center gap-1.5 rounded-t-lg px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'text-[var(--accent-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {t.icon}
                {t.label}
                {active && (
                  <motion.span
                    layoutId="money-tab-indicator"
                    transition={prefersReduced ? { duration: 0 } : SPRING_MORPH}
                    className="absolute inset-x-1 -bottom-[1px] h-0.5 rounded-full bg-[var(--accent-primary)]"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </motion.div>
      </LayoutGroup>

      {noAccountWarning && activeTab === 'accounts' && (
        <div className="rounded-lg border border-[var(--accent-highlight)]/45 bg-[var(--accent-highlight)]/15 px-4 py-2.5 text-xs text-[var(--accent-highlight-text)]">
          Create at least one financial account (e.g., Cash, Bank, bKash) before recording income or expenses.
        </div>
      )}

      {/* Date Range Controls & Overview Widget Controls */}
      {(activeTab === 'overview' || activeTab === 'transactions') && (
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={datePreset}
              onChange={(e) => setDatePreset(e.target.value as DateRangePreset)}
              className="rounded-lg border border-[var(--input-border)] bg-[var(--surface-card)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)]"
            >
              {RANGE_OPTIONS.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
            {datePreset === 'custom' && (
              <>
                <input
                  type="date"
                  min="1900-01-01"
                  max="9999-12-31"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value.replace(/^(\d{4})\d+-/, '$1-'))}
                  className="rounded-lg border border-[var(--input-border)] bg-[var(--surface-card)] px-2.5 py-1.5 text-xs"
                />
                <span className="text-xs text-[var(--text-secondary)]">to</span>
                <input
                  type="date"
                  min="1900-01-01"
                  max="9999-12-31"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value.replace(/^(\d{4})\d+-/, '$1-'))}
                  className="rounded-lg border border-[var(--input-border)] bg-[var(--surface-card)] px-2.5 py-1.5 text-xs"
                />
              </>
            )}
            <AnimatePresence initial={false} mode="wait">
              {activeTab === 'overview' && isEditingWidgets && (
                <motion.span
                  key="money-editing-badge"
                  initial={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.94 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.94 }}
                  transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--accent-primary)]/35 bg-[var(--accent-primary)]/12 px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-primary)]"
                >
                  Editing layout
                </motion.span>
              )}
              {activeTab === 'overview' && !isEditingWidgets && moneyLayoutSavedToast && (
                <motion.span
                  key="money-saved-badge"
                  initial={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.94 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.94 }}
                  transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--color-success-border)] bg-[var(--color-success-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--color-success-text)]"
                >
                  <Check className="h-3 w-3" />
                  Saved
                </motion.span>
              )}
            </AnimatePresence>
          </div>

          {activeTab === 'overview' && (
            <WidgetLayoutToolbar
              surfaceLabel="Money Management"
              customizeLabel="Customize Layout"
              hiddenWidgets={hiddenMoneyWidgets}
              isEditing={isEditingWidgets}
              setIsEditing={setIsEditingWidgets}
              showAddWidgets={showAddMoneyWidgets}
              setShowAddWidgets={setShowAddMoneyWidgets}
              addWidgetsWrapRef={moneyAddWidgetsWrapRef}
              dragSource={moneyDragSource}
              beginDrag={beginMoneyDrag}
              clearDragState={clearMoneyDragState}
              showWidget={showMoneyWidget}
              restoreDefaultLayout={restoreDefaultMoneyLayout}
              handleEnterEdit={handleEnterMoneyEdit}
              handleSaveAndExitEdit={handleSaveAndExitMoneyEdit}
            />
          )}
        </div>
      )}

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={activeTab}
          initial={prefersReduced ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0, transition: prefersReduced ? { duration: 0 } : VIEW_TRANSITION }}
          exit={prefersReduced ? { opacity: 1 } : { opacity: 0, y: -4, transition: VIEW_EXIT_TRANSITION }}
          className="space-y-5"
        >
      {/* OVERVIEW */}
      {activeTab === 'overview' && (
        <>
          {isEditingWidgets && (
            <p className="text-xs text-[var(--text-secondary)]">
              Drag widgets to rearrange, click × to hide (your financial records stay safe), or drag hidden cards from Widgets.
            </p>
          )}
          {enabledMoneyWidgets.length === 0 ? (
            <div
              data-layout-edit-keep="true"
              onDragOver={(e) => {
                if (!moneyDragSourceRef.current) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'copy';
                if (moneyDragOverTarget !== 'grid-end') setMoneyDragOverTarget('grid-end');
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                  setMoneyDragOverTarget(null);
                }
              }}
              onDrop={(e) => handleMoneyDropOnTarget(e, 'grid-end')}
              className={`rounded-xl border border-dashed p-12 text-center transition-colors ${
                moneyDragOverTarget === 'grid-end'
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/8 ring-2 ring-[var(--accent-primary)]/30'
                  : 'border-[var(--input-border)] bg-[var(--surface-card)]'
              }`}
            >
              <p className="text-sm font-medium text-[var(--text-secondary)]">
                {moneyDragSource?.from === 'available'
                  ? 'Drop widget here to add it to Money Management.'
                  : 'All Money Management widgets are hidden.'}
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsEditingWidgets(true);
                    setShowAddMoneyWidgets(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] transition-colors cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Widgets
                </button>
                <button
                  type="button"
                  onClick={restoreDefaultMoneyLayout}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-muted)] bg-[var(--surface-elevated)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:opacity-90 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Restore Default Layout
                </button>
              </div>
            </div>
          ) : (
            <div className={`grid grid-cols-1 md:grid-cols-2 gap-4 ${isEditingWidgets ? 'pb-4' : ''}`}>
              {enabledMoneyWidgets.map((w, idx) => {
                const isFullWidth =
                  w.id === 'summary' ||
                  w.id === 'incomeVsExpense' ||
                  w.id === 'spendingByCategory' ||
                  w.id === 'recentTransactions';
                return (
                  <EditableWidgetCard
                    key={w.id}
                    id={w.id}
                    label={w.label}
                    surfaceLabel="Money Management"
                    index={idx}
                    totalCount={enabledMoneyWidgets.length}
                    isFullWidth={isFullWidth}
                    isEditing={isEditingWidgets}
                    dragSource={moneyDragSource}
                    dragOverTarget={moneyDragOverTarget}
                    dragSourceRef={moneyDragSourceRef}
                    setDragOverTarget={setMoneyDragOverTarget}
                    beginDrag={beginMoneyDrag}
                    clearDragState={clearMoneyDragState}
                    handleDropOnTarget={handleMoneyDropOnTarget}
                    hideWidget={hideMoneyWidget}
                    moveWidgetByOffset={moveMoneyWidgetByOffset}
                    moveWidgetToTarget={moveMoneyWidgetToTarget}
                  >
                    {renderOverviewWidget(w.id)}
                  </EditableWidgetCard>
                );
              })}

              {isEditingWidgets && moneyDragSource !== null && (
                <div
                  data-layout-edit-keep="true"
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect =
                      moneyDragSourceRef.current?.from === 'available' ? 'copy' : 'move';
                    if (moneyDragOverTarget !== 'grid-end') setMoneyDragOverTarget('grid-end');
                  }}
                  onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                      if (moneyDragOverTarget === 'grid-end') setMoneyDragOverTarget(null);
                    }
                  }}
                  onDrop={(e) => handleMoneyDropOnTarget(e, 'grid-end')}
                  className={`md:col-span-2 flex items-center justify-center rounded-2xl border-2 border-dashed py-6 text-xs font-semibold transition-colors ${
                    moneyDragOverTarget === 'grid-end'
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/12 text-[var(--accent-primary)]'
                      : 'border-[var(--border-muted)] bg-[var(--surface-card)]/50 text-[var(--text-secondary)]'
                  }`}
                >
                  Drop here to place widget at the end
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* TRANSACTIONS */}
      {activeTab === 'transactions' && (
        <div className="space-y-4">
          <section className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              <div className="relative lg:col-span-2">
                <Search className="h-3.5 w-3.5 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search merchant, source, notes..."
                  className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] pl-8 pr-3 py-2 text-xs"
                />
              </div>
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2.5 py-2 text-xs"
              >
                <option value="all">All Types</option>
                <option value="income">Income</option>
                <option value="expense">Expense</option>
                <option value="transfer">Transfer</option>
                <option value="adjustment">Adjustment</option>
                <option value="refund">Refund</option>
              </select>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2.5 py-2 text-xs"
              >
                <option value="all">All Categories</option>
                {allCategories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select
                value={accountFilter}
                onChange={(e) => setAccountFilter(e.target.value)}
                className="rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2.5 py-2 text-xs"
              >
                <option value="all">All Accounts</option>
                {transactions.some((t) => isAllAccountsScope(t.accountId)) && (
                  <option value={ALL_ACCOUNTS_SCOPE_ID}>All-Accounts Scope</option>
                )}
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                  className="rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2.5 py-1.5 text-xs"
                >
                  <option value="date_desc">Newest First</option>
                  <option value="date_asc">Oldest First</option>
                  <option value="amount_desc">Highest Amount</option>
                  <option value="amount_asc">Lowest Amount</option>
                </select>
                {selectedIds.length > 0 && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-[var(--text-secondary)]">{selectedIds.length} selected:</span>
                    <select
                      value={bulkCat}
                      onChange={(e) => setBulkCat(e.target.value)}
                      className="rounded border border-[var(--input-border)] bg-[var(--app-background)] px-2 py-1 text-[11px]"
                    >
                      {allCategories.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        onBulkCategorize(selectedIds, bulkCat);
                        setSelectedIds([]);
                      }}
                      className="inline-flex items-center gap-1 rounded bg-[var(--accent-primary)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] cursor-pointer"
                    >
                      <Check className="h-3 w-3" />
                      Apply Category
                    </button>
                  </div>
                )}
              </div>
              <button
                type="button"
                disabled={filteredTxs.length === 0}
                onClick={handleExportCSV}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--input-border)] px-3 py-1.5 text-xs font-medium text-[var(--text-strong)] hover:bg-[var(--surface-hover)] disabled:opacity-40 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </button>
            </div>
          </section>

          {filteredTxs.length === 0 ? (
            <section className="ld-frosted-surface rounded-xl border border-dashed border-[var(--input-border)] bg-[var(--surface-card)] p-10 text-center text-xs text-[var(--text-secondary)]">
              No transactions match your current filters.
            </section>
          ) : (
            <div className="ld-frosted-surface divide-y divide-[var(--border-muted)] rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] overflow-hidden">
              {filteredTxs.slice(0, visibleTxLimit).map((tx) => {
                const accountLabel = formatTransactionAccountLabel(tx.accountId, accountMap);
                const toAcc = tx.toAccountId ? accountMap.get(tx.toAccountId) : null;
                const checked = selectedIdSet.has(tx.id);
                return (
                  <div
                    key={tx.id}
                    className="ld-list-item flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs hover:bg-[var(--surface-hover)]"
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedIds((prev) =>
                            prev.includes(tx.id) ? prev.filter((id) => id !== tx.id) : [...prev, tx.id]
                          )
                        }
                        className="mt-1 rounded border-[var(--input-border)] accent-[var(--accent-primary)] focus:ring-[var(--focus-ring)]"
                        aria-label={`Select ${tx.title}`}
                      />
                      <div className="min-w-0">
                        <p className="font-medium text-[var(--text-primary)] truncate">
                          {tx.title}
                        </p>
                        <p className="text-[11px] text-[var(--text-secondary)] truncate">
                          {tx.date} · <span className="capitalize">{tx.type}</span> · {tx.category} ·{' '}
                          {accountLabel}
                          {toAcc ? ` → ${toAcc.name}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`font-mono tabular-nums font-semibold mr-2 ${
                          tx.type === 'income' || tx.type === 'refund'
                            ? 'text-[var(--color-success-text)]'
                            : tx.type === 'expense'
                            ? 'text-[var(--color-error-text)]'
                            : 'text-[var(--text-strong)]'
                        }`}
                      >
                        {tx.type === 'expense' || (tx.type === 'adjustment' && tx.adjustmentDirection === 'subtract')
                          ? '-'
                          : tx.type === 'transfer'
                          ? ''
                          : '+'}
                        {fmt(tx.amount, tx.currency)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDuplicateTx(tx)}
                        title="Duplicate"
                        className="rounded p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] cursor-pointer"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingTx(tx);
                          setTxModalType(tx.type);
                          setTxModalOpen(true);
                        }}
                        title="Edit"
                        className="rounded p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] cursor-pointer"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTxTarget(tx)}
                        title="Delete"
                        className="rounded p-1.5 text-[var(--text-secondary)] hover:bg-[var(--color-error-soft)] hover:text-[var(--color-error-text)] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
              {filteredTxs.length > visibleTxLimit && (
                <div className="flex items-center justify-between gap-2 px-4 py-3 text-xs bg-[var(--surface-elevated)]/60">
                  <span className="text-[var(--text-secondary)]">
                    Showing {visibleTxLimit} of {filteredTxs.length} transactions
                  </span>
                  <button
                    type="button"
                    onClick={() => setVisibleTxLimit((n) => n + 100)}
                    className="rounded-lg border border-[var(--border-muted)] bg-[var(--surface-card)] px-3 py-1.5 font-medium text-[var(--accent-secondary)] hover:bg-[var(--surface-hover)] cursor-pointer"
                  >
                    Show 100 more
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {activeTab === 'accounts' && (
        <AccountsView
          accounts={accounts}
          transactions={transactions}
          defaultCurrency={currency}
          useBangladeshiGrouping={useBD}
          onSaveAccount={onSaveAccount}
          onDeleteAccount={onDeleteAccount}
        />
      )}

      {activeTab === 'budgets' && (
        <BudgetsView
          budgets={budgets}
          transactions={transactions}
          defaultCurrency={currency}
          useBangladeshiGrouping={useBD}
          expenseCategories={expenseCategories}
          onSaveBudget={onSaveBudget}
          onDeleteBudget={onDeleteBudget}
        />
      )}

      {activeTab === 'goals' && (
        <SavingsGoalsView
          goals={goals}
          accounts={accounts}
          defaultCurrency={currency}
          useBangladeshiGrouping={useBD}
          onSaveGoal={onSaveGoal}
          onDeleteGoal={onDeleteGoal}
        />
      )}

      {activeTab === 'recurring' && (
        <RecurringBillsView
          rules={recurring}
          accounts={accounts}
          defaultCurrency={currency}
          useBangladeshiGrouping={useBD}
          incomeCategories={incomeCategories}
          expenseCategories={expenseCategories}
          onSaveRule={onSaveRecurring}
          onDeleteRule={onDeleteRecurring}
          onMarkPaid={onMarkRecurringPaid}
        />
      )}

      {activeTab === 'calendar' && (
        <FinancialCalendarView
          rules={recurring}
          transactions={transactions}
          useBangladeshiGrouping={useBD}
          onMarkPaid={onMarkRecurringPaid}
        />
      )}

      {activeTab === 'reports' && (
        <Suspense
          fallback={
            <div className="flex items-center justify-center py-16 text-xs text-[var(--text-secondary)]">
              <div className="h-4 w-4 animate-spin rounded-full border-2 border-[var(--border-muted)] border-t-[var(--accent-primary)] mr-2.5" />
              Loading reports…
            </div>
          }
        >
          <MoneyAnalytics
            accounts={accounts}
            transactions={transactions}
            budgets={budgets}
            goals={goals}
            currency={currency}
            useBangladeshiGrouping={useBD}
            isDarkActive={isDarkActive}
          />
        </Suspense>
      )}
        </motion.div>
      </AnimatePresence>

      {/* Transaction Add / Edit Modal */}
      <TransactionModal
        open={txModalOpen}
        initialType={txModalType}
        editingTx={editingTx}
        accounts={accounts}
        defaultCurrency={currency}
        incomeCategories={incomeCategories}
        expenseCategories={expenseCategories}
        onAddCategory={addCategory}
        onRenameCategory={renameCategory}
        onRequestDeleteCategory={handleRequestDeleteCategory}
        onClose={() => {
          setTxModalOpen(false);
          setEditingTx(null);
        }}
        onSave={onSaveTransaction}
      />

      {/* Delete Transaction Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteTxTarget)}
        title={`Delete transaction "${deleteTxTarget?.title || ''}"?`}
        description="Account balances and budget calculations will update immediately."
        confirmLabel="Delete"
        danger
        onCancel={() => setDeleteTxTarget(null)}
        onConfirm={() => {
          if (deleteTxTarget) onDeleteTransaction(deleteTxTarget.id);
          setDeleteTxTarget(null);
        }}
      />

      {/* Money Management Settings & Overview Widget Customization Live Right Drawer */}
      <RightDrawer
        open={settingsModalOpen}
        onClose={() => setSettingsModalOpen(false)}
        title="Money Management Options"
        subtitle="Adjust currency, categories, balances, and overview layout live."
        ariaLabel="Money Management options"
        widthClass="sm:w-[460px]"
        footer={
          <div className="flex justify-end">
            <motion.button
              whileTap={prefersReduced ? undefined : BUTTON_TAP}
              type="button"
              onClick={() => setSettingsModalOpen(false)}
              className="rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] transition-colors cursor-pointer"
            >
              Done
            </motion.button>
          </div>
        }
      >
        <div className="space-y-4">

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="mm-default-currency"
                className="block text-xs font-medium text-[var(--text-strong)] mb-1"
              >
                Default Currency
              </label>
              <select
                id="mm-default-currency"
                data-autofocus
                value={currency}
                onChange={(e) =>
                  onUpdateFinanceSettings({
                    ...financeSettings,
                    defaultCurrency: e.target.value as CurrencyCode,
                  })
                }
                className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none"
              >
                {(Object.keys(CURRENCY_META) as CurrencyCode[]).map((code) => (
                  <option key={code} value={code}>
                    {code} — {CURRENCY_META[code].name} ({CURRENCY_META[code].symbol})
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-2.5 text-xs text-[var(--text-strong)] sm:pt-5">
              <AnimatedSwitch
                id="mm-bd-grouping-switch"
                size="sm"
                checked={useBD}
                onChange={(checked) =>
                  onUpdateFinanceSettings({
                    ...financeSettings,
                    useBangladeshiNumberFormat: checked,
                  })
                }
              />
              <label htmlFor="mm-bd-grouping-switch" className="cursor-pointer">
                Use Bangladeshi digit grouping (1,00,000)
              </label>
            </div>
          </div>

          {/* Configurable Default Date Filter */}
          <div>
            <label
              htmlFor="mm-default-date-range"
              className="block text-xs font-medium text-[var(--text-strong)] mb-1"
            >
              Default Date Filter
            </label>
            <select
              id="mm-default-date-range"
              value={financeSettings.defaultDateRange || 'this_month'}
              onChange={(e) => {
                const next = e.target.value as Exclude<DateRangePreset, 'custom'>;
                setDatePreset(next);
                onUpdateFinanceSettings({
                  ...financeSettings,
                  defaultDateRange: next,
                });
              }}
              className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none"
            >
              {RANGE_OPTIONS.filter((r) => r.id !== 'custom').map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>

          {/* Custom Category Manager */}
          <div className="space-y-2 border-t border-[var(--border-muted)] pt-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[var(--text-primary)]">
                Custom Categories
              </p>
              <div className="inline-flex rounded-lg border border-[var(--input-border)] p-0.5 bg-[var(--app-background)]">
                {(['expense', 'income'] as const).map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    onClick={() => {
                      setCatManagerType(kind);
                      setRenamingCategory(null);
                    }}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium capitalize cursor-pointer transition-colors ${
                      catManagerType === kind
                        ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {kind === 'expense' ? 'Cash Out' : 'Cash In'}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCategory();
                  }
                }}
                placeholder={`New ${catManagerType === 'expense' ? 'expense' : 'income'} category…`}
                className="flex-1 rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[var(--focus-ring)] focus:outline-none"
              />
              <button
                type="button"
                onClick={handleAddCategory}
                className="inline-flex items-center gap-1 rounded-lg bg-[var(--color-success)] px-3 py-1.5 text-xs font-medium text-[var(--color-success-fg)] hover:opacity-90 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </div>

            <div className="divide-y divide-[var(--border-muted)] max-h-44 overflow-y-auto rounded-lg border border-[var(--border-muted)]">
              {(catManagerType === 'income' ? incomeCategories : expenseCategories).map((cat) => {
                const count = transactions.filter((t) => t.category === cat).length;
                const isRenaming = renamingCategory?.oldName === cat;
                return (
                  <div
                    key={cat}
                    className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs"
                  >
                    {isRenaming ? (
                      <div className="flex flex-1 items-center gap-1.5">
                        <input
                          type="text"
                          autoFocus
                          value={renamingCategory.newName}
                          onChange={(e) =>
                            setRenamingCategory({ oldName: cat, newName: e.target.value })
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleCommitRenameCategory();
                            } else if (e.key === 'Escape') {
                              e.preventDefault();
                              e.stopPropagation();
                              setRenamingCategory(null);
                            }
                          }}
                          className="flex-1 rounded border border-[var(--accent-primary)] bg-[var(--app-background)] px-2 py-0.5 text-xs text-[var(--text-primary)] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={handleCommitRenameCategory}
                          className="rounded bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-primary-fg)] cursor-pointer"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setRenamingCategory(null)}
                          className="rounded px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="min-w-0 truncate">
                          <span className="font-medium text-[var(--text-primary)]">
                            {cat}
                          </span>
                          {count > 0 && (
                            <span className="ml-1.5 text-[10px] text-[var(--text-secondary)] tabular-nums">
                              ({count} used)
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => setRenamingCategory({ oldName: cat, newName: cat })}
                            className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] cursor-pointer"
                            title="Rename category"
                            aria-label={`Rename ${cat}`}
                          >
                            <Edit3 className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRequestDeleteCategory(catManagerType, cat)}
                            className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--color-error-soft)] hover:text-[var(--color-error-text)] cursor-pointer"
                            title="Remove category"
                            aria-label={`Remove ${cat}`}
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {accounts.length > 0 && (
            <div className="space-y-1.5 border-t border-[var(--border-muted)] pt-3">
              <p className="text-xs font-semibold text-[var(--text-primary)]">
                Accounts Included in Current Balance
              </p>
              <div className="grid grid-cols-2 gap-1.5 max-h-32 overflow-y-auto">
                {accounts.map((a) => {
                  const included =
                    financeSettings.includedBalanceAccountIds === null
                      ? a.includeInBalance
                      : financeSettings.includedBalanceAccountIds.includes(a.id);
                  return (
                    <label
                      key={a.id}
                      className="flex items-center gap-2 rounded-lg border border-[var(--input-border)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={included}
                        onChange={() => {
                          const currentIds =
                            financeSettings.includedBalanceAccountIds === null
                              ? accounts.filter((x) => x.includeInBalance).map((x) => x.id)
                              : financeSettings.includedBalanceAccountIds;
                          const nextIds = included
                            ? currentIds.filter((id) => id !== a.id)
                            : [...currentIds, a.id];
                          onUpdateFinanceSettings({
                            ...financeSettings,
                            includedBalanceAccountIds: nextIds,
                          });
                        }}
                        className="rounded border-[var(--input-border)] accent-[var(--accent-primary)]"
                      />
                      <span className="truncate">
                        {a.name} ({formatMoney(computeAccountBalance(a, transactions), a.currency, useBD)})
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <div className="space-y-1.5 border-t border-[var(--border-muted)] pt-3">
            <p className="text-xs font-semibold text-[var(--text-primary)]">
              Overview Widgets (Show / Hide / Reorder)
            </p>
            <div className="divide-y divide-[var(--border-muted)] max-h-52 overflow-y-auto">
              {widgets.map((w, idx) => (
                <div key={w.id} className="flex items-center justify-between gap-2 py-2 text-xs">
                  <div className="flex items-center gap-2.5 min-w-0 text-[var(--text-primary)]">
                    <AnimatedSwitch
                      id={`mm-widget-toggle-${w.id}`}
                      size="sm"
                      checked={w.enabled}
                      onChange={() =>
                        onUpdateFinanceSettings({
                          ...financeSettings,
                          widgets: widgets.map((item) =>
                            item.id === w.id ? { ...item, enabled: !item.enabled } : item
                          ),
                        })
                      }
                      ariaLabel={`Toggle ${w.label}`}
                    />
                    <label htmlFor={`mm-widget-toggle-${w.id}`} className="truncate cursor-pointer">
                      {w.label}
                    </label>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      aria-label={`Move ${w.label} up`}
                      onClick={() => {
                        const copy = [...widgets];
                        const [m] = copy.splice(idx, 1);
                        copy.splice(idx - 1, 0, m);
                        onUpdateFinanceSettings({ ...financeSettings, widgets: copy });
                      }}
                      className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === widgets.length - 1}
                      aria-label={`Move ${w.label} down`}
                      onClick={() => {
                        const copy = [...widgets];
                        const [m] = copy.splice(idx, 1);
                        copy.splice(idx + 1, 0, m);
                        onUpdateFinanceSettings({ ...financeSettings, widgets: copy });
                      }}
                      className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

        </div>
      </RightDrawer>

      {/* Reassign Transactions before Deleting Category */}
      <MotionModal
        open={Boolean(deletingCategory)}
        onClose={() => setDeletingCategory(null)}
        maxWidthClass="sm:max-w-md"
        ariaLabel="Reassign category transactions"
      >
        {deletingCategory && (
          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Remove category “{deletingCategory.name}”?
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              {deletingCategory.usageCount} historical transaction
              {deletingCategory.usageCount === 1 ? '' : 's'} currently use this category. To protect
              your records, choose which category should receive them before removing “
              {deletingCategory.name}”.
            </p>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--text-strong)]">
                Reassign transactions to
              </span>
              <select
                value={deletingCategory.reassignTo}
                onChange={(e) =>
                  setDeletingCategory({ ...deletingCategory, reassignTo: e.target.value })
                }
                className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-xs"
              >
                {(deletingCategory.kind === 'income' ? incomeCategories : expenseCategories)
                  .filter((c) => c !== deletingCategory.name)
                  .map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                <option value="Uncategorized">Uncategorized</option>
              </select>
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingCategory(null)}
                className="rounded-lg border border-[var(--input-border)] px-3.5 py-2 text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteCategory}
                className="rounded-lg bg-[var(--color-error)] px-4 py-2 text-xs font-semibold text-[var(--color-error-fg)] hover:opacity-90 cursor-pointer"
              >
                Reassign & Remove
              </button>
            </div>
          </div>
        )}
      </MotionModal>
    </div>
  );
});
