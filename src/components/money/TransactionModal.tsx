import React, { useEffect, useRef, useState } from 'react';
import { LayoutGroup, motion, useReducedMotion } from 'motion/react';
import { Check, Edit3, Paperclip, Plus, Trash2, X } from 'lucide-react';
import {
  CurrencyCode,
  EXPENSE_CATEGORIES,
  FinanceAccount,
  FinanceTransaction,
  FinanceTransactionType,
  INCOME_CATEGORIES,
} from '../../types';
import { generateId } from '../../lib/db';
import {
  ALL_ACCOUNTS_SCOPE_ID,
  CURRENCY_META,
  getAllAccountsCurrency,
  isAllAccountsScope,
  todayISO,
} from '../../lib/finance';
import { MotionModal } from '../common/MotionModal';
import { BUTTON_TAP } from '../../lib/motion';
import { SPRING_MORPH } from '../../motion/springs';

interface TransactionModalProps {
  open: boolean;
  initialType?: FinanceTransactionType;
  editingTx: FinanceTransaction | null;
  accounts: FinanceAccount[];
  defaultCurrency: CurrencyCode;
  incomeCategories?: string[];
  expenseCategories?: string[];
  onAddCategory?: (kind: 'income' | 'expense', name: string) => { ok: boolean; error?: string };
  onRenameCategory?: (
    kind: 'income' | 'expense',
    oldName: string,
    newName: string
  ) => { ok: boolean; error?: string };
  onRequestDeleteCategory?: (kind: 'income' | 'expense', name: string) => void;
  onClose: () => void;
  onSave: (tx: FinanceTransaction) => void;
}

const TX_TYPES: { id: FinanceTransactionType; label: string }[] = [
  { id: 'income', label: 'Income' },
  { id: 'expense', label: 'Expense' },
  { id: 'transfer', label: 'Transfer' },
  { id: 'adjustment', label: 'Adjustment' },
  { id: 'refund', label: 'Refund' },
];

export const TransactionModal: React.FC<TransactionModalProps> = ({
  open,
  initialType = 'expense',
  editingTx,
  accounts,
  defaultCurrency,
  incomeCategories = INCOME_CATEGORIES,
  expenseCategories = EXPENSE_CATEGORIES,
  onAddCategory,
  onRenameCategory,
  onRequestDeleteCategory,
  onClose,
  onSave,
}) => {
  const prefersReduced = useReducedMotion();
  const [type, setType] = useState<FinanceTransactionType>(initialType);
  const [amount, setAmount] = useState('');
  const [adjustmentDirection, setAdjustmentDirection] = useState<'add' | 'subtract'>('add');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('');
  const [date, setDate] = useState(todayISO());
  const [accountId, setAccountId] = useState('');
  const [toAccountId, setToAccountId] = useState('');
  const [notes, setNotes] = useState('');
  const [attachmentName, setAttachmentName] = useState<string | null>(null);
  const [attachmentDataUrl, setAttachmentDataUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showCatManager, setShowCatManager] = useState(false);
  const [newCatInput, setNewCatInput] = useState('');
  const [catRenameTarget, setCatRenameTarget] = useState<{ oldName: string; draft: string } | null>(null);
  const [catError, setCatError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;
    setError(null);
    setCatError(null);
    setShowCatManager(false);
    setNewCatInput('');
    setCatRenameTarget(null);
    if (editingTx) {
      setType(editingTx.type);
      setAmount(String(editingTx.amount));
      setAdjustmentDirection(editingTx.adjustmentDirection || 'add');
      setTitle(editingTx.title);
      setCategory(editingTx.category);
      setDate(editingTx.date);
      setAccountId(editingTx.accountId);
      setToAccountId(editingTx.toAccountId || '');
      setNotes(editingTx.notes || '');
      setAttachmentName(editingTx.attachmentName || null);
      setAttachmentDataUrl(editingTx.attachmentDataUrl || null);
    } else {
      const nextType = initialType;
      setType(nextType);
      setAmount('');
      setAdjustmentDirection('add');
      setTitle('');
      setCategory(
        nextType === 'income'
          ? incomeCategories[0] || 'Other Income'
          : nextType === 'transfer'
          ? 'Transfer'
          : nextType === 'adjustment'
          ? 'Balance Adjustment'
          : expenseCategories[0] || 'Other'
      );
      setDate(todayISO());
      setAccountId(accounts[0]?.id || '');
      setToAccountId(accounts[1]?.id || '');
      setNotes('');
      setAttachmentName(null);
      setAttachmentDataUrl(null);
    }
  }, [open, editingTx, initialType, accounts, incomeCategories, expenseCategories]);

  useEffect(() => {
    if (!open) return;
    if (type === 'transfer' && isAllAccountsScope(accountId)) {
      const firstId = accounts[0]?.id || '';
      setAccountId(firstId);
      setToAccountId(accounts.find((a) => a.id !== firstId)?.id || '');
      return;
    }
    if (!isAllAccountsScope(accountId) && (!accountId || !accounts.some((a) => a.id === accountId))) {
      setAccountId(accounts[0]?.id || '');
    }
    if (type === 'transfer' && toAccountId && !accounts.some((a) => a.id === toAccountId)) {
      setToAccountId(accounts.find((a) => a.id !== accountId)?.id || '');
    }
  }, [open, accounts, type, accountId, toAccountId]);

  const baseCategories =
    type === 'income'
      ? incomeCategories
      : type === 'transfer'
      ? ['Transfer']
      : type === 'adjustment'
      ? ['Balance Adjustment']
      : expenseCategories;
  const categories =
    category && !baseCategories.includes(category)
      ? [category, ...baseCategories]
      : baseCategories;

  const isAllAccountsSelected = type !== 'transfer' && isAllAccountsScope(accountId);
  const selectedAccount = isAllAccountsSelected ? undefined : accounts.find((a) => a.id === accountId);
  const currency: CurrencyCode = isAllAccountsSelected
    ? getAllAccountsCurrency(accounts, defaultCurrency)
    : selectedAccount?.currency || defaultCurrency;

  const handleAttachment = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 1.5 * 1024 * 1024) {
      setError('Receipt/attachment must be under 1.5 MB for local offline storage.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAttachmentName(file.name);
        setAttachmentDataUrl(reader.result);
        setError(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(amount);
    if (!Number.isFinite(num) || num <= 0) {
      setError('Enter an amount greater than 0.');
      return;
    }
    if (accounts.length === 0 || !accountId) {
      setError('Create or select a financial account first.');
      return;
    }
    if (type !== 'transfer' && !isAllAccountsScope(accountId) && !accounts.some((a) => a.id === accountId)) {
      setError('Selected account is no longer available. Choose an active account.');
      return;
    }
    if (type === 'transfer') {
      if (isAllAccountsScope(accountId) || !toAccountId || toAccountId === accountId) {
        setError('Select two different individual accounts for the transfer.');
        return;
      }
    }

    const nowIso = new Date().toISOString();
    const tx: FinanceTransaction = {
      id: editingTx?.id || generateId(),
      type,
      amount: Math.round((num + Number.EPSILON) * 100) / 100,
      adjustmentDirection: type === 'adjustment' ? adjustmentDirection : undefined,
      currency,
      title:
        title.trim() ||
        (type === 'income'
          ? category || 'Income'
          : type === 'transfer'
          ? 'Account Transfer'
          : type === 'adjustment'
          ? 'Balance Adjustment'
          : category || 'Expense'),
      category: category || (type === 'income' ? 'Other Income' : 'Other'),
      date: date || todayISO(),
      accountId,
      toAccountId: type === 'transfer' ? toAccountId : null,
      notes: notes.trim(),
      attachmentName,
      attachmentDataUrl,
      recurringId: editingTx?.recurringId || null,
      recurringOccurrenceKey: editingTx?.recurringOccurrenceKey || null,
      createdAt: editingTx?.createdAt || nowIso,
      updatedAt: nowIso,
      syncVersion: editingTx?.syncVersion,
      originDeviceId: editingTx?.originDeviceId,
    };
    onSave(tx);
    onClose();
  };

  return (
    <MotionModal
      open={open}
      onClose={onClose}
      maxWidthClass="sm:max-w-lg"
      ariaLabel={editingTx ? 'Edit transaction' : 'Add transaction'}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-[var(--text-primary)]">
            {editingTx ? 'Edit Transaction' : 'Record Transaction'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] cursor-pointer"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Type Selector */}
        <LayoutGroup id="tx-modal-type">
          <div className="ld-frosted-segmented flex flex-wrap gap-1 rounded-lg bg-[var(--surface-elevated)] p-1">
            {TX_TYPES.map((t) => {
              const active = type === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setType(t.id);
                    if (t.id === 'transfer' && isAllAccountsScope(accountId)) {
                      const firstId = accounts[0]?.id || '';
                      setAccountId(firstId);
                      setToAccountId(accounts.find((a) => a.id !== firstId)?.id || '');
                    }
                    setCategory(
                      t.id === 'income'
                        ? incomeCategories[0] || 'Other Income'
                        : t.id === 'transfer'
                        ? 'Transfer'
                        : t.id === 'adjustment'
                        ? 'Balance Adjustment'
                        : expenseCategories[0] || 'Other'
                    );
                  }}
                  className={`relative flex-1 rounded-md px-2 py-1.5 text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                    active
                      ? 'text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="tx-modal-type-thumb"
                      transition={prefersReduced ? { duration: 0 } : SPRING_MORPH}
                      className="ld-frosted-thumb absolute inset-0 rounded-md bg-[var(--surface-card)] shadow-sm"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10">{t.label}</span>
                </button>
              );
            })}
          </div>
        </LayoutGroup>

        {error && (
          <div className="rounded-lg border border-[var(--color-error-border)] bg-[var(--color-error-soft)] px-3 py-2 text-xs text-[var(--color-error-text)]">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
              Amount ({CURRENCY_META[currency].symbol})
            </label>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
              className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 font-mono tabular-nums text-sm font-semibold text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none"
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
              required
              value={date}
              onChange={(e) => setDate(e.target.value.replace(/^(\d{4})\d+-/, '$1-'))}
              className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none"
            />
          </div>
        </div>

        {type === 'adjustment' && (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setAdjustmentDirection('add')}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                adjustmentDirection === 'add'
                  ? 'border-[var(--color-success)] bg-[var(--color-success-soft)] text-[var(--color-success-text)]'
                  : 'border-[var(--input-border)] text-[var(--text-strong)]'
              }`}
            >
              + Add to Balance
            </button>
            <button
              type="button"
              onClick={() => setAdjustmentDirection('subtract')}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                adjustmentDirection === 'subtract'
                  ? 'border-[var(--color-error)] bg-[var(--color-error-soft)] text-[var(--color-error-text)]'
                  : 'border-[var(--input-border)] text-[var(--text-strong)]'
              }`}
            >
              − Subtract from Balance
            </button>
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
            {type === 'income'
              ? 'Source of Income'
              : type === 'transfer'
              ? 'Transfer Description'
              : type === 'adjustment'
              ? 'Adjustment Reason'
              : 'Where Money Was Spent / Merchant'}
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={
              type === 'income'
                ? 'e.g. Monthly Salary, Freelance Client'
                : type === 'transfer'
                ? 'e.g. Move to Savings'
                : 'e.g. Grocery Store, University Fee'
            }
            className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {type !== 'transfer' && type !== 'adjustment' && (
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-xs font-medium text-[var(--text-strong)]">
                  Category
                </label>
                {(onAddCategory || onRenameCategory || onRequestDeleteCategory) && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowCatManager((prev) => !prev);
                      setCatError(null);
                      setCatRenameTarget(null);
                    }}
                    className="text-[11px] font-medium text-[var(--accent-secondary)] hover:underline cursor-pointer"
                  >
                    {showCatManager ? 'Done' : 'Manage'}
                  </button>
                )}
              </div>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
              >
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
              {type === 'transfer' ? 'From Account' : type === 'income' ? 'Received Into Account' : 'Account'}
            </label>
            <select
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
            >
              {type !== 'transfer' && accounts.length > 0 && (
                <option value={ALL_ACCOUNTS_SCOPE_ID}>
                  All Accounts ({accounts.length} {accounts.length === 1 ? 'account' : 'accounts'})
                </option>
              )}
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.currency})
                </option>
              ))}
            </select>
            {isAllAccountsSelected && (
              <p className="mt-1 truncate text-[11px] text-[var(--text-secondary)]">
                Represents all {accounts.length} current {accounts.length === 1 ? 'account' : 'accounts'} ({accounts.map((a) => a.name).join(', ')})
              </p>
            )}
          </div>

          {type === 'transfer' && (
            <div>
              <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
                To Account
              </label>
              <select
                value={toAccountId}
                onChange={(e) => setToAccountId(e.target.value)}
                className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
              >
                <option value="">Select account…</option>
                {accounts
                  .filter((a) => a.id !== accountId)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.currency})
                    </option>
                  ))}
              </select>
            </div>
          )}
        </div>

        {showCatManager && type !== 'transfer' && type !== 'adjustment' && (
          <div className="rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-[var(--text-strong)]">
                Manage {type === 'income' ? 'Income' : 'Expense'} Categories
              </span>
              {catError && <span className="text-[11px] text-[var(--color-error-text)]">{catError}</span>}
            </div>
            {onAddCategory && (
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={newCatInput}
                  onChange={(e) => {
                    setNewCatInput(e.target.value);
                    setCatError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      const kind = type === 'income' ? 'income' : 'expense';
                      const trimmed = newCatInput.trim();
                      const res = onAddCategory(kind, trimmed);
                      if (res.ok) {
                        setCategory(trimmed);
                        setNewCatInput('');
                        setCatError(null);
                      } else {
                        setCatError(res.error || 'Could not add category');
                      }
                    }
                  }}
                  placeholder={`New ${type === 'income' ? 'income' : 'expense'} category…`}
                  className="flex-1 rounded-md border border-[var(--input-border)] bg-[var(--surface-card)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                />
                <button
                  type="button"
                  onClick={() => {
                    const kind = type === 'income' ? 'income' : 'expense';
                    const trimmed = newCatInput.trim();
                    const res = onAddCategory(kind, trimmed);
                    if (res.ok) {
                      setCategory(trimmed);
                      setNewCatInput('');
                      setCatError(null);
                    } else {
                      setCatError(res.error || 'Could not add category');
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-md bg-[var(--accent-primary)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] cursor-pointer"
                >
                  <Plus className="h-3 w-3" />
                  Add
                </button>
              </div>
            )}
            <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
              {(type === 'income' ? incomeCategories : expenseCategories).map((c) => {
                const isEditing = catRenameTarget?.oldName === c;
                const kind = type === 'income' ? 'income' : 'expense';
                return (
                  <div
                    key={c}
                    className="flex items-center justify-between gap-2 rounded-md border border-[var(--border-muted)] bg-[var(--surface-card)] px-2.5 py-1 text-xs"
                  >
                    {isEditing ? (
                      <div className="flex flex-1 items-center gap-1">
                        <input
                          type="text"
                          autoFocus
                          value={catRenameTarget.draft}
                          onChange={(e) =>
                            setCatRenameTarget({ oldName: c, draft: e.target.value })
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && onRenameCategory) {
                              e.preventDefault();
                              const trimmed = catRenameTarget.draft.trim();
                              const res = onRenameCategory(kind, c, trimmed);
                              if (res.ok) {
                                if (category === c) setCategory(trimmed);
                                setCatRenameTarget(null);
                                setCatError(null);
                              } else {
                                setCatError(res.error || 'Could not rename category');
                              }
                            } else if (e.key === 'Escape') {
                              setCatRenameTarget(null);
                            }
                          }}
                          className="flex-1 rounded border border-[var(--accent-primary)] bg-[var(--app-background)] px-2 py-0.5 text-xs"
                        />
                        <button
                          type="button"
                          aria-label="Save category name"
                          onClick={() => {
                            if (!onRenameCategory) return;
                            const trimmed = catRenameTarget.draft.trim();
                            const res = onRenameCategory(kind, c, trimmed);
                            if (res.ok) {
                              if (category === c) setCategory(trimmed);
                              setCatRenameTarget(null);
                              setCatError(null);
                            } else {
                              setCatError(res.error || 'Could not rename category');
                            }
                          }}
                          className="rounded p-1 text-[var(--color-success-text)] hover:bg-[var(--color-success-soft)] cursor-pointer"
                        >
                          <Check className="h-3 w-3" />
                        </button>
                      </div>
                    ) : (
                      <span className="truncate text-[var(--text-primary)]">{c}</span>
                    )}
                    {!isEditing && (
                      <div className="flex items-center gap-0.5 shrink-0">
                        {onRenameCategory && (
                          <button
                            type="button"
                            aria-label={`Rename ${c}`}
                            onClick={() => {
                              setCatRenameTarget({ oldName: c, draft: c });
                              setCatError(null);
                            }}
                            className="rounded p-1 text-[var(--text-secondary)] hover:text-[var(--text-strong)] hover:bg-[var(--surface-hover)] cursor-pointer"
                          >
                            <Edit3 className="h-3 w-3" />
                          </button>
                        )}
                        {onRequestDeleteCategory && (
                          <button
                            type="button"
                            aria-label={`Remove ${c}`}
                            onClick={() => {
                              onRequestDeleteCategory(kind, c);
                              if (category === c) {
                                const remaining = (
                                  kind === 'income' ? incomeCategories : expenseCategories
                                ).filter((x) => x !== c);
                                setCategory(remaining[0] || 'Uncategorized');
                              }
                            }}
                            className="rounded p-1 text-[var(--text-secondary)] hover:text-[var(--color-error-text)] hover:bg-[var(--color-error-soft)] cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
            Notes (optional)
          </label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Additional details…"
            className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-xs text-[var(--text-primary)] resize-none focus:border-[var(--focus-ring)] focus:outline-none"
          />
        </div>

        {/* Receipt Attachment */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--input-border)] px-3 py-1.5 text-xs font-medium text-[var(--text-strong)] hover:bg-[var(--surface-hover)] cursor-pointer"
            >
              <Paperclip className="h-3.5 w-3.5" />
              {attachmentName ? 'Replace Receipt' : 'Attach Receipt'}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*,application/pdf"
              onChange={handleAttachment}
              className="sr-only"
            />
            {attachmentName && (
              <span className="truncate text-[11px] text-[var(--text-secondary)] max-w-[180px]">
                {attachmentName}
              </span>
            )}
          </div>
          {attachmentName && (
            <button
              type="button"
              onClick={() => {
                setAttachmentName(null);
                setAttachmentDataUrl(null);
              }}
              className="text-[11px] text-[var(--color-error-text)] hover:underline cursor-pointer"
            >
              Remove
            </button>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border-muted)]">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[var(--input-border)] px-4 py-2 text-xs font-medium text-[var(--text-strong)] hover:bg-[var(--surface-hover)] cursor-pointer"
          >
            Cancel
          </button>
          <motion.button
            whileTap={prefersReduced ? undefined : BUTTON_TAP}
            type="submit"
            className="rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-xs font-medium text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] cursor-pointer"
          >
            {editingTx ? 'Save Changes' : 'Save Transaction'}
          </motion.button>
        </div>
      </form>
    </MotionModal>
  );
};
