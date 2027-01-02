import {
  CurrencyCode,
  FinanceAccount,
  FinanceRecurrenceFrequency,
  FinanceRecurring,
  FinanceTransaction,
} from '../types';

export const ALL_ACCOUNTS_SCOPE_ID = '__all_accounts__';

export function isAllAccountsScope(accountId: string | null | undefined): boolean {
  return accountId === ALL_ACCOUNTS_SCOPE_ID;
}

export function getAllAccountsCurrency(
  accounts: FinanceAccount[],
  fallback: CurrencyCode
): CurrencyCode {
  if (accounts.length === 0) return fallback;
  const first = accounts[0].currency;
  return accounts.every((a) => a.currency === first) ? first : fallback;
}

export function formatTransactionAccountLabel(
  accountId: string | null | undefined,
  accountMap: Map<string, FinanceAccount>
): string {
  if (isAllAccountsScope(accountId)) return 'All Accounts';
  if (!accountId) return 'Account';
  return accountMap.get(accountId)?.name || 'Account';
}

export const CURRENCY_META: Record<CurrencyCode, { symbol: string; name: string; decimals: number }> = {
  BDT: { symbol: '৳', name: 'Bangladeshi Taka', decimals: 2 },
  USD: { symbol: '$', name: 'US Dollar', decimals: 2 },
  EUR: { symbol: '€', name: 'Euro', decimals: 2 },
  GBP: { symbol: '£', name: 'British Pound', decimals: 2 },
  INR: { symbol: '₹', name: 'Indian Rupee', decimals: 2 },
  SAR: { symbol: '﷼', name: 'Saudi Riyal', decimals: 2 },
  AED: { symbol: 'د.إ', name: 'UAE Dirham', decimals: 2 },
  CAD: { symbol: 'C$', name: 'Canadian Dollar', decimals: 2 },
  AUD: { symbol: 'A$', name: 'Australian Dollar', decimals: 2 },
  JPY: { symbol: '¥', name: 'Japanese Yen', decimals: 0 },
};

export const ACCOUNT_COLORS = [
  '#2563EB',
  '#059669',
  '#0D9488',
  '#D97706',
  '#E11D48',
  '#4F46E5',
  '#475569',
];

export type DateRangePreset =
  | 'today'
  | 'yesterday'
  | 'this_week'
  | 'last_week'
  | 'this_month'
  | 'last_month'
  | 'this_year'
  | 'last_year'
  | 'custom'
  | 'all_time';

export function todayISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function currentMonthKey(): string {
  return todayISO().slice(0, 7);
}

export function prevMonthKey(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(y, (m || 1) - 2, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function formatMoney(
  amount: number,
  currency: CurrencyCode = 'BDT',
  useBangladeshiGrouping = true
): string {
  const meta = CURRENCY_META[currency] || CURRENCY_META.BDT;
  const safe = Number.isFinite(amount) ? amount : 0;
  const neg = safe < 0;
  const abs = Math.abs(safe);
  const locale = useBangladeshiGrouping && (currency === 'BDT' || currency === 'INR') ? 'en-IN' : 'en-US';
  const formatted = new Intl.NumberFormat(locale, {
    minimumFractionDigits: meta.decimals,
    maximumFractionDigits: meta.decimals,
  }).format(abs);
  return `${neg ? '-' : ''}${meta.symbol}${formatted}`;
}

export function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(y, (m || 1) - 1, 1);
  return d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

export function getDateRangeBounds(
  preset: DateRangePreset,
  customStart: string,
  customEnd: string,
  now = new Date()
): { start: string | null; end: string | null } {
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  switch (preset) {
    case 'today': {
      const s = fmt(now);
      return { start: s, end: s };
    }
    case 'yesterday': {
      const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
      const s = fmt(y);
      return { start: s, end: s };
    }
    case 'this_week': {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay());
      const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
      return { start: fmt(start), end: fmt(end) };
    }
    case 'last_week': {
      const thisWeekStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay());
      const start = new Date(thisWeekStart.getFullYear(), thisWeekStart.getMonth(), thisWeekStart.getDate() - 7);
      const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
      return { start: fmt(start), end: fmt(end) };
    }
    case 'this_month': {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      return { start: fmt(start), end: fmt(end) };
    }
    case 'last_month': {
      const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const end = new Date(now.getFullYear(), now.getMonth(), 0);
      return { start: fmt(start), end: fmt(end) };
    }
    case 'this_year': {
      return { start: `${now.getFullYear()}-01-01`, end: `${now.getFullYear()}-12-31` };
    }
    case 'last_year': {
      const ly = now.getFullYear() - 1;
      return { start: `${ly}-01-01`, end: `${ly}-12-31` };
    }
    case 'custom': {
      return {
        start: customStart || null,
        end: customEnd || null,
      };
    }
    case 'all_time':
      return { start: null, end: null };
  }
}

export function filterTransactionsByDateRange(
  txs: FinanceTransaction[],
  start: string | null,
  end: string | null
): FinanceTransaction[] {
  return txs.filter((tx) => {
    if (start && tx.date < start) return false;
    if (end && tx.date > end) return false;
    return true;
  });
}

/** Round to 2 decimal places safely to avoid IEEE 754 floating-point drift (e.g. 0.1 + 0.2) */
export function roundMoney(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

/**
 * Computes exact per-account balance from opening balance + income + refunds
 * - expenses +/- adjustments +/- transfers (transfers never count as income/expense).
 */
export function computeAccountBalance(account: FinanceAccount, txs: FinanceTransaction[]): number {
  let bal = Number(account.openingBalance) || 0;
  for (const tx of txs) {
    const amt = Math.max(0, Number(tx.amount) || 0);
    if (tx.type === 'income' || tx.type === 'refund') {
      if (tx.accountId === account.id) bal += amt;
    } else if (tx.type === 'expense') {
      if (tx.accountId === account.id) bal -= amt;
    } else if (tx.type === 'adjustment') {
      if (tx.accountId === account.id) {
        bal += tx.adjustmentDirection === 'subtract' ? -amt : amt;
      }
    } else if (tx.type === 'transfer') {
      if (tx.accountId === account.id) bal -= amt;
      if (tx.toAccountId === account.id) bal += amt;
    }
  }
  return roundMoney(bal);
}

export interface FinanceSummary {
  totalReceived: number;
  totalSpent: number;
  netCashFlow: number;
  currentBalance: number;
  openingBalances: number;
  netAdjustments: number;
  mixedCurrencyWarning: boolean;
}

/**
 * Computes summary metrics strictly following:
 * Current Balance = Opening Balances + Total Income - Total Expenses + Net Adjustments
 * (Refunds reduce net spending or count in received consistently; transfers excluded from income/expenses.)
 */
export function computeFinanceSummary(
  accounts: FinanceAccount[],
  allTxs: FinanceTransaction[],
  rangeTxs: FinanceTransaction[],
  includedAccountIds: string[] | null,
  targetCurrency: CurrencyCode
): FinanceSummary {
  const includedSet =
    includedAccountIds === null
      ? new Set(accounts.filter((a) => a.includeInBalance).map((a) => a.id))
      : new Set(includedAccountIds);

  const selectedAccounts = accounts.filter((a) => includedSet.has(a.id));
  const currencySet = new Set<CurrencyCode>(selectedAccounts.map((a) => a.currency));
  const mixedCurrencyWarning =
    currencySet.size > 1 || (currencySet.size === 1 && !currencySet.has(targetCurrency));

  const hasAnyAccount = accounts.length > 0;
  const includeAllScopeTx =
    hasAnyAccount && (includedAccountIds === null || selectedAccounts.length > 0);

  // Filter range metrics to selected accounts & matching targetCurrency if multiple currencies exist
  let totalReceived = 0;
  let totalSpent = 0;

  for (const tx of rangeTxs) {
    if (isAllAccountsScope(tx.accountId)) {
      if (!includeAllScopeTx) continue;
    } else if (selectedAccounts.length > 0 && !includedSet.has(tx.accountId)) {
      continue;
    }
    if (tx.currency !== targetCurrency && mixedCurrencyWarning) continue;
    const amt = Math.max(0, Number(tx.amount) || 0);
    if (tx.type === 'income') {
      totalReceived += amt;
    } else if (tx.type === 'refund') {
      totalSpent = Math.max(0, totalSpent - amt);
    } else if (tx.type === 'expense') {
      totalSpent += amt;
    }
  }

  let openingBalances = 0;
  let allTimeIncome = 0;
  let allTimeExpense = 0;
  let netAdjustments = 0;
  let transferNet = 0;

  for (const acc of selectedAccounts) {
    if (acc.currency === targetCurrency || !mixedCurrencyWarning) {
      openingBalances += Number(acc.openingBalance) || 0;
    }
  }

  for (const tx of allTxs) {
    if (tx.currency !== targetCurrency && mixedCurrencyWarning) continue;
    const amt = Math.max(0, Number(tx.amount) || 0);
    if (tx.type === 'transfer') {
      const fromIncluded = includedSet.has(tx.accountId);
      const toIncluded = tx.toAccountId ? includedSet.has(tx.toAccountId) : false;
      if (fromIncluded && !toIncluded) transferNet -= amt;
      if (!fromIncluded && toIncluded) transferNet += amt;
      continue;
    }
    if (isAllAccountsScope(tx.accountId)) {
      if (!includeAllScopeTx) continue;
    } else if (!includedSet.has(tx.accountId)) {
      continue;
    }
    if (tx.type === 'income') allTimeIncome += amt;
    else if (tx.type === 'refund') allTimeExpense -= amt;
    else if (tx.type === 'expense') allTimeExpense += amt;
    else if (tx.type === 'adjustment') {
      netAdjustments += tx.adjustmentDirection === 'subtract' ? -amt : amt;
    }
  }

  const currentBalance = roundMoney(
    openingBalances + allTimeIncome - allTimeExpense + netAdjustments + transferNet
  );

  return {
    totalReceived: roundMoney(totalReceived),
    totalSpent: roundMoney(totalSpent),
    netCashFlow: roundMoney(totalReceived - totalSpent),
    currentBalance,
    openingBalances: roundMoney(openingBalances),
    netAdjustments: roundMoney(netAdjustments),
    mixedCurrencyWarning,
  };
}

export function computeMonthlyCategorySpent(
  txs: FinanceTransaction[],
  monthKey: string,
  currency: CurrencyCode
): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const tx of txs) {
    if (!tx.date.startsWith(monthKey)) continue;
    if (tx.currency !== currency) continue;
    if (tx.type === 'expense') {
      totals[tx.category] = roundMoney((totals[tx.category] || 0) + tx.amount);
    } else if (tx.type === 'refund') {
      totals[tx.category] = roundMoney(Math.max(0, (totals[tx.category] || 0) - tx.amount));
    }
  }
  return totals;
}

export function computeMonthlyTrend(
  txs: FinanceTransaction[],
  currency: CurrencyCode,
  monthsBack = 6
): { monthKey: string; label: string; income: number; expense: number; net: number }[] {
  const now = new Date();
  const result: { monthKey: string; label: string; income: number; expense: number; net: number }[] = [];
  for (let i = monthsBack - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const label = d.toLocaleDateString(undefined, { month: 'short' });
    let income = 0;
    let expense = 0;
    for (const tx of txs) {
      if (!tx.date.startsWith(key) || tx.currency !== currency) continue;
      if (tx.type === 'income') income += tx.amount;
      else if (tx.type === 'expense') expense += tx.amount;
      else if (tx.type === 'refund') expense = Math.max(0, expense - tx.amount);
    }
    result.push({
      monthKey: key,
      label,
      income: roundMoney(income),
      expense: roundMoney(expense),
      net: roundMoney(income - expense),
    });
  }
  return result;
}

function advanceDateByFrequency(date: Date, freq: FinanceRecurrenceFrequency, interval: number): Date {
  const step = Math.max(1, Math.round(interval || 1));
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  switch (freq) {
    case 'daily':
      next.setDate(next.getDate() + step);
      break;
    case 'weekly':
      next.setDate(next.getDate() + step * 7);
      break;
    case 'monthly':
      next.setMonth(next.getMonth() + step);
      break;
    case 'yearly':
      next.setFullYear(next.getFullYear() + step);
      break;
    case 'custom':
      next.setDate(next.getDate() + step);
      break;
  }
  return next;
}

function dateToISO(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export interface RecurringOccurrence {
  occurrenceKey: string;
  recurring: FinanceRecurring;
  dueDate: string;
  isPaid: boolean;
  isOverdue: boolean;
}

export function getUpcomingRecurringOccurrences(
  rules: FinanceRecurring[],
  fromDateIso: string,
  toDateIso: string
): RecurringOccurrence[] {
  const occurrences: RecurringOccurrence[] = [];
  const today = todayISO();

  for (const rule of rules) {
    if (!rule.active) continue;
    const paidSet = new Set(rule.paidOccurrenceKeys || []);
    const [sy, sm, sd] = rule.startDate.split('-').map(Number);
    if (!sy || !sm || !sd) continue;
    let cursor = new Date(sy, sm - 1, sd);
    let safety = 0;

    while (safety++ < 500) {
      const iso = dateToISO(cursor);
      if (iso > toDateIso) break;
      if (rule.endDate && iso > rule.endDate) break;
      if (iso >= fromDateIso) {
        const key = `${rule.id}:${iso}`;
        const isPaid = paidSet.has(key);
        occurrences.push({
          occurrenceKey: key,
          recurring: rule,
          dueDate: iso,
          isPaid,
          isOverdue: !isPaid && iso < today,
        });
      }
      cursor = advanceDateByFrequency(cursor, rule.frequency, rule.interval);
    }
  }

  return occurrences.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

export function transactionsToCSV(
  txs: FinanceTransaction[],
  accounts: FinanceAccount[]
): string {
  const accMap = new Map(accounts.map((a) => [a.id, a.name]));
  const escape = (val: string | number | null | undefined) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const header = ['Date', 'Type', 'Title', 'Category', 'Amount', 'Currency', 'Account', 'To Account', 'Notes'];
  const rows = txs.map((tx) => {
    const signed =
      tx.type === 'expense' || (tx.type === 'adjustment' && tx.adjustmentDirection === 'subtract')
        ? -Math.abs(tx.amount)
        : Math.abs(tx.amount);
    return [
      tx.date,
      tx.type,
      tx.title,
      tx.category,
      signed.toFixed(2),
      tx.currency,
      isAllAccountsScope(tx.accountId) ? 'All Accounts' : accMap.get(tx.accountId) || tx.accountId,
      tx.toAccountId ? accMap.get(tx.toAccountId) || tx.toAccountId : '',
      tx.notes || '',
    ]
      .map(escape)
      .join(',');
  });
  return [header.join(','), ...rows].join('\n');
}
