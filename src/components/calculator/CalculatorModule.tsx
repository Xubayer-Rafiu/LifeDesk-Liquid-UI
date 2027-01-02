import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'motion/react';
import {
  Banknote,
  Calculator,
  Check,
  Copy,
  Delete,
  History,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  CashOutChargeMode,
  CashOutFeeRule,
  CashOutRounding,
  calculateCashOut,
  evaluateExpression,
} from '../../lib/calculator';
import { VIEW_EXIT_TRANSITION, VIEW_TRANSITION } from '../../lib/motion';
import { SPRING_MORPH, SPRING_TACTILE, TACTILE_TAP } from '../../motion/springs';

interface CalcHistoryEntry {
  id: string;
  expr: string;
  result: string;
  at: string;
}

const CALC_HISTORY_KEY = 'lifedesk_calc_history_v1';

function loadCalcHistory(): CalcHistoryEntry[] {
  try {
    const raw = localStorage.getItem(CALC_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 40) : [];
  } catch {
    return [];
  }
}

function saveCalcHistory(list: CalcHistoryEntry[]): void {
  try {
    localStorage.setItem(CALC_HISTORY_KEY, JSON.stringify(list.slice(0, 40)));
  } catch {
    // Non-fatal
  }
}

function fmtTaka(amount: number): string {
  return `৳${new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)}`;
}

export const CalculatorModule: React.FC = memo(() => {
  const prefersReduced = useReducedMotion();
  const [mode, setMode] = useState<'standard' | 'cashout'>('standard');

  // Standard calculator state
  const [expr, setExpr] = useState('');
  const [resultText, setResultText] = useState('0');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [justEvaluated, setJustEvaluated] = useState(false);
  const [history, setHistory] = useState<CalcHistoryEntry[]>(() => loadCalcHistory());
  const [showHistory, setShowHistory] = useState(true);

  // Cash-out calculator state (strictly independent of Money Management)
  const [availableInput, setAvailableInput] = useState('0');
  const [chargeMode, setChargeMode] = useState<CashOutChargeMode>('per_1000');
  const [chargeValueInput, setChargeValueInput] = useState('0');
  const [feeRule, setFeeRule] = useState<CashOutFeeRule>('proportional');
  const [minFeeInput, setMinFeeInput] = useState('0');
  const [rounding, setRounding] = useState<CashOutRounding>('exact');
  const [incrementInput, setIncrementInput] = useState('0');
  const [copiedCashOut, setCopiedCashOut] = useState(false);
  const [copiedStd, setCopiedStd] = useState(false);
  const copiedCashOutTimerRef = useRef<number | null>(null);
  const copiedStdTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copiedCashOutTimerRef.current) window.clearTimeout(copiedCashOutTimerRef.current);
      if (copiedStdTimerRef.current) window.clearTimeout(copiedStdTimerRef.current);
    };
  }, []);

  const appendToken = useCallback(
    (token: string) => {
      setErrorText(null);
      const isOperator = ['+', '-', '*', '/', '×', '÷', '−'].includes(token);
      setExpr((prev) => {
        if (justEvaluated) {
          setJustEvaluated(false);
          if (isOperator) {
            return `${resultText.replace(/,/g, '')} ${token} `;
          }
          return token;
        }
        if (isOperator) {
          const trimmed = prev.trimEnd();
          if (!trimmed) return token === '-' ? '-' : '';
          return `${trimmed} ${token} `;
        }
        return `${prev}${token}`;
      });
    },
    [justEvaluated, resultText]
  );

  const handleClear = useCallback(() => {
    setExpr('');
    setResultText('0');
    setErrorText(null);
    setJustEvaluated(false);
  }, []);

  const handleBackspace = useCallback(() => {
    setErrorText(null);
    setJustEvaluated(false);
    setExpr((prev) => {
      const trimmed = prev.endsWith(' ') ? prev.trimEnd() : prev;
      return trimmed.slice(0, -1).trimEnd();
    });
  }, []);

  const handleEquals = useCallback(() => {
    if (!expr.trim()) return;
    const res = evaluateExpression(expr);
    if (!res.ok) {
      setErrorText(res.error);
      return;
    }
    setErrorText(null);
    setResultText(res.formatted);
    setJustEvaluated(true);
    const entry: CalcHistoryEntry = {
      id: `${Date.now()}`,
      expr: expr.trim(),
      result: res.formatted,
      at: new Date().toLocaleTimeString(),
    };
    setHistory((prev) => {
      const next = [entry, ...prev].slice(0, 40);
      saveCalcHistory(next);
      return next;
    });
  }, [expr]);

  // Windows keyboard support when in Standard Calculator mode
  useEffect(() => {
    if (mode !== 'standard') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') return;

      if (/^[0-9.]$/.test(e.key)) {
        e.preventDefault();
        appendToken(e.key);
      } else if (e.key === '+' || e.key === '-') {
        e.preventDefault();
        appendToken(e.key);
      } else if (e.key === '*') {
        e.preventDefault();
        appendToken('×');
      } else if (e.key === '/') {
        e.preventDefault();
        appendToken('÷');
      } else if (e.key === '%') {
        e.preventDefault();
        appendToken('%');
      } else if (e.key === '(' || e.key === ')') {
        e.preventDefault();
        appendToken(e.key);
      } else if (e.key === 'Enter' || e.key === '=') {
        e.preventDefault();
        handleEquals();
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        handleClear();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, appendToken, handleEquals, handleBackspace, handleClear]);

  const livePreview = useMemo(() => {
    if (!expr.trim() || justEvaluated) return null;
    const res = evaluateExpression(expr);
    return res.ok ? res.formatted : null;
  }, [expr, justEvaluated]);

  const cashOutResult = useMemo(
    () =>
      calculateCashOut({
        availableBalance: Number(availableInput) || 0,
        chargeMode,
        chargeValue: Number(chargeValueInput) || 0,
        feeRule,
        minimumFee: Number(minFeeInput) || 0,
        rounding,
        incrementUnit: Number(incrementInput) || 0,
      }),
    [availableInput, chargeMode, chargeValueInput, feeRule, minFeeInput, rounding, incrementInput]
  );

  const handleCopyCashOut = async () => {
    const summary = [
      `Available Balance: ${fmtTaka(cashOutResult.availableBalance)}`,
      `Cash-Out Amount: ${fmtTaka(cashOutResult.cashOutAmount)}`,
      `Estimated Charge: ${fmtTaka(cashOutResult.estimatedCharge)}`,
      `Total Deducted: ${fmtTaka(cashOutResult.totalDeducted)}`,
      `Remaining Balance: ${fmtTaka(cashOutResult.remainingBalance)}`,
      `Formula: ${cashOutResult.formulaText}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(summary);
      setCopiedCashOut(true);
      if (copiedCashOutTimerRef.current) window.clearTimeout(copiedCashOutTimerRef.current);
      copiedCashOutTimerRef.current = window.setTimeout(() => setCopiedCashOut(false), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleCopyStandard = async () => {
    try {
      await navigator.clipboard.writeText(resultText.replace(/,/g, ''));
      setCopiedStd(true);
      if (copiedStdTimerRef.current) window.clearTimeout(copiedStdTimerRef.current);
      copiedStdTimerRef.current = window.setTimeout(() => setCopiedStd(false), 1600);
    } catch {
      // ignore
    }
  };

  const handleResetCashOut = () => {
    setAvailableInput('0');
    setChargeMode('per_1000');
    setChargeValueInput('0');
    setFeeRule('proportional');
    setMinFeeInput('0');
    setRounding('exact');
    setIncrementInput('0');
  };

  const keypad: { label: string; token?: string; kind: 'num' | 'op' | 'fn' | 'eq'; action?: () => void }[] = [
    { label: 'C', kind: 'fn', action: handleClear },
    { label: '(', token: '(', kind: 'fn' },
    { label: ')', token: ')', kind: 'fn' },
    { label: '÷', token: '÷', kind: 'op' },
    { label: '7', token: '7', kind: 'num' },
    { label: '8', token: '8', kind: 'num' },
    { label: '9', token: '9', kind: 'num' },
    { label: '×', token: '×', kind: 'op' },
    { label: '4', token: '4', kind: 'num' },
    { label: '5', token: '5', kind: 'num' },
    { label: '6', token: '6', kind: 'num' },
    { label: '−', token: '-', kind: 'op' },
    { label: '1', token: '1', kind: 'num' },
    { label: '2', token: '2', kind: 'num' },
    { label: '3', token: '3', kind: 'num' },
    { label: '+', token: '+', kind: 'op' },
    { label: '%', token: '%', kind: 'fn' },
    { label: '0', token: '0', kind: 'num' },
    { label: '.', token: '.', kind: 'num' },
    { label: '=', kind: 'eq', action: handleEquals },
  ];

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight text-[var(--text-primary)]">
            Calculator
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Standalone decimal-safe arithmetic and independent Cash-Out Charge calculator.
          </p>
        </div>

        <LayoutGroup id="calc-mode-switch">
          <div className="ld-frosted-segmented relative inline-flex rounded-xl border border-[var(--border-muted)] bg-[var(--surface-elevated)] p-1">
            <button
              type="button"
              onClick={() => setMode('standard')}
              className={`relative z-10 inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                mode === 'standard'
                  ? 'text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {mode === 'standard' && (
                <motion.span
                  layoutId="calc-mode-thumb"
                  transition={prefersReduced ? { duration: 0 } : SPRING_MORPH}
                  className="ld-frosted-thumb absolute inset-0 -z-10 rounded-lg bg-[var(--surface-card)] shadow-sm"
                  aria-hidden="true"
                />
              )}
              <Calculator className="h-3.5 w-3.5" />
              Standard
            </button>
            <button
              type="button"
              onClick={() => setMode('cashout')}
              className={`relative z-10 inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                mode === 'cashout'
                  ? 'text-[var(--accent-primary-fg)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {mode === 'cashout' && (
                <motion.span
                  layoutId="calc-mode-thumb"
                  transition={prefersReduced ? { duration: 0 } : SPRING_MORPH}
                  className="ld-frosted-thumb absolute inset-0 -z-10 rounded-lg bg-[var(--accent-primary)] shadow-sm"
                  aria-hidden="true"
                />
              )}
              <Banknote className="h-3.5 w-3.5" />
              Cash-Out Charge
            </button>
          </div>
        </LayoutGroup>
      </div>

      <AnimatePresence mode="wait" initial={false}>
      {mode === 'standard' ? (
        <motion.div
          key="calc-standard"
          initial={prefersReduced ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0, transition: prefersReduced ? { duration: 0 } : VIEW_TRANSITION }}
          exit={prefersReduced ? { opacity: 1 } : { opacity: 0, y: -4, transition: VIEW_EXIT_TRANSITION }}
          className="grid grid-cols-1 lg:grid-cols-3 gap-5"
        >
          {/* Calculator body */}
          <section className="calc-surface ld-frosted-surface lg:col-span-2 rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-5 sm:p-6 space-y-4">
            <div className="ld-calc-display rounded-xl border border-[var(--border-muted)] bg-[var(--app-background)] p-4 sm:p-5 text-right h-[142px] sm:h-[150px] shrink-0 overflow-hidden flex flex-col justify-between">
              <div className="flex h-7 shrink-0 items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
                <span className="min-w-0 truncate font-mono leading-none">{expr || 'Use keyboard or tap buttons'}</span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleCopyStandard()}
                    className="rounded p-1 hover:bg-[var(--surface-hover)] cursor-pointer"
                    aria-label="Copy result"
                    title="Copy result"
                  >
                    {copiedStd ? <Check className="h-3.5 w-3.5 text-[var(--color-success-text)]" /> : <Copy className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={handleBackspace}
                    className="rounded p-1 hover:bg-[var(--surface-hover)] cursor-pointer"
                    aria-label="Backspace"
                    title="Delete last character"
                  >
                    <Delete className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <div className="flex flex-col justify-end shrink-0">
                <div className="flex h-[48px] sm:h-[54px] shrink-0 items-center justify-end overflow-hidden">
                  {errorText ? (
                    <p className="truncate text-lg font-semibold leading-none text-[var(--color-error-text)]">
                      {errorText}
                    </p>
                  ) : (
                    <div className="w-full overflow-x-auto overflow-y-hidden no-scrollbar text-right font-mono tabular-nums text-[clamp(2rem,4vw,2.75rem)] font-semibold leading-none whitespace-nowrap text-[var(--text-primary)]">
                      {justEvaluated ? resultText : livePreview || resultText}
                    </div>
                  )}
                </div>
                <p
                  aria-hidden={Boolean(errorText || justEvaluated || !livePreview)}
                  className={`h-4 shrink-0 font-mono text-[11px] leading-4 text-[var(--text-secondary)] transition-opacity duration-150 ${
                    !errorText && !justEvaluated && livePreview
                      ? 'opacity-100'
                      : 'opacity-0 pointer-events-none select-none'
                  }`}
                >
                  Preview
                </p>
              </div>
            </div>

            <div className="calc-keypad grid grid-cols-4 gap-2.5">
              {keypad.map((btn) => (
                <motion.button
                  key={btn.label}
                  type="button"
                  whileTap={prefersReduced ? undefined : TACTILE_TAP}
                  transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                  onClick={() => (btn.action ? btn.action() : appendToken(btn.token || btn.label))}
                  className={`calc-btn flex h-[56px] sm:h-[60px] items-center justify-center rounded-xl text-base font-semibold cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus-ring)] ${
                    btn.kind === 'eq'
                      ? 'border border-transparent bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)]'
                      : btn.kind === 'op'
                      ? 'ld-calc-btn bg-[var(--surface-elevated)] text-[var(--accent-teal)] border border-[var(--border-muted)] hover:bg-[var(--surface-hover)]'
                      : btn.kind === 'fn'
                      ? 'ld-calc-btn bg-[var(--surface-elevated)] text-[var(--accent-amber)] border border-[var(--border-muted)] hover:bg-[var(--surface-hover)]'
                      : 'ld-calc-btn border border-[var(--border-muted)] bg-[var(--input-background)] text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] font-mono'
                  }`}
                >
                  {btn.label}
                </motion.button>
              ))}
            </div>
          </section>

          {/* Calculation History */}
          <section className="calc-surface ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-5 flex flex-col">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border-muted)]">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                <History className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                History ({history.length})
              </div>
              <div className="flex items-center gap-2">
                {history.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setHistory([]);
                      saveCalcHistory([]);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] text-[var(--text-secondary)] hover:text-[var(--color-error-text)] cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                    Clear
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowHistory((v) => !v)}
                  className="text-[11px] font-medium text-[var(--accent-primary)] dark:text-[var(--accent-secondary)] cursor-pointer lg:hidden"
                >
                  {showHistory ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>

            {showHistory && (
              <div className="mt-3 flex-1 space-y-2 max-h-[380px] overflow-y-auto overflow-x-hidden">
                {history.length === 0 ? (
                  <p className="py-10 text-center text-xs text-[var(--text-secondary)]">
                    Your recent calculations will appear here.
                  </p>
                ) : (
                  <AnimatePresence mode="popLayout" initial={false}>
                    {history.map((item) => (
                      <motion.button
                        key={item.id}
                        layout={prefersReduced ? false : 'position'}
                        type="button"
                        initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.985 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.97 }}
                        transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                        whileTap={prefersReduced ? undefined : TACTILE_TAP}
                        onClick={() => {
                          setExpr(item.expr);
                          setResultText(item.result);
                          setJustEvaluated(false);
                        }}
                        className="w-full rounded-lg px-3 py-2 text-right hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                      >
                        <div className="font-mono text-[11px] text-[var(--text-secondary)] truncate">{item.expr} =</div>
                        <div className="font-mono tabular-nums text-sm font-semibold text-[var(--text-primary)]">
                          {item.result}
                        </div>
                      </motion.button>
                    ))}
                  </AnimatePresence>
                )}
              </div>
            )}
          </section>
        </motion.div>
      ) : (
        <motion.div
          key="calc-cashout"
          initial={prefersReduced ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0, transition: prefersReduced ? { duration: 0 } : VIEW_TRANSITION }}
          exit={prefersReduced ? { opacity: 1 } : { opacity: 0, y: -4, transition: VIEW_EXIT_TRANSITION }}
          className="grid grid-cols-1 lg:grid-cols-5 gap-5"
        >
          {/* Inputs */}
          <section className="calc-surface ld-frosted-surface lg:col-span-2 rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-5 sm:p-6 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Withdrawal Inputs
              </h2>
              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                Independent of Money Management balances. Operations are never auto-recorded as transactions.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-strong)] mb-1.5">
                Available Balance (৳)
              </label>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                value={availableInput}
                onChange={(e) => setAvailableInput(e.target.value)}
                placeholder="0.00"
                className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2.5 font-mono tabular-nums text-sm font-semibold text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-strong)] mb-1.5">
                Charge Entry Method
              </label>
              <LayoutGroup id="calc-cashout-charge-mode">
                <div
                  role="radiogroup"
                  aria-label="Charge entry method"
                  className="ld-frosted-segmented relative grid grid-cols-2 rounded-xl border border-[var(--border-muted)] bg-[var(--surface-elevated)] p-1"
                >
                  {(
                    [
                      { id: 'per_1000' as CashOutChargeMode, label: 'Per ৳1,000' },
                      { id: 'percent' as CashOutChargeMode, label: 'Percentage (%)' },
                    ]
                  ).map((opt) => {
                    const active = chargeMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setChargeMode(opt.id)}
                        className={`relative z-10 rounded-lg px-3 py-2 text-xs font-medium cursor-pointer transition-colors ${
                          active
                            ? 'text-[var(--accent-primary-fg)]'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="calc-cashout-charge-mode-thumb"
                            transition={prefersReduced ? { duration: 0 } : SPRING_MORPH}
                            className="ld-frosted-thumb absolute inset-0 -z-10 rounded-lg bg-[var(--accent-primary)] shadow-sm"
                            aria-hidden="true"
                          />
                        )}
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </LayoutGroup>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-strong)] mb-1.5">
                {chargeMode === 'per_1000' ? 'Cash-Out Charge per ৳1,000 (৳)' : 'Cash-Out Charge (%)'}
              </label>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                max={chargeMode === 'percent' ? 100 : undefined}
                value={chargeValueInput}
                onChange={(e) => setChargeValueInput(e.target.value)}
                className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 font-mono tabular-nums text-sm text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[var(--text-strong)] mb-1.5">
                  Fee Calculation Rule
                </label>
                <select
                  value={feeRule}
                  onChange={(e) => setFeeRule(e.target.value as CashOutFeeRule)}
                  className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2.5 py-2 text-xs text-[var(--text-primary)]"
                >
                  <option value="proportional">Proportional (exact)</option>
                  <option value="per_started_1000">Per started ৳1,000</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-strong)] mb-1.5">
                  Minimum Fee (৳)
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.5"
                  value={minFeeInput}
                  onChange={(e) => setMinFeeInput(e.target.value)}
                  className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2.5 py-2 font-mono tabular-nums text-xs text-[var(--text-primary)]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[var(--text-strong)] mb-1.5">
                  Rounding Rule
                </label>
                <select
                  value={rounding}
                  onChange={(e) => setRounding(e.target.value as CashOutRounding)}
                  className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2.5 py-2 text-xs text-[var(--text-primary)]"
                >
                  <option value="exact">Exact (paisa / 2 decimals)</option>
                  <option value="floor_1">Whole ৳1</option>
                  <option value="floor_10">Nearest ৳10 down</option>
                  <option value="floor_100">Nearest ৳100 down</option>
                  <option value="floor_500">Nearest ৳500 down</option>
                  <option value="floor_1000">Nearest ৳1,000 down</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-strong)] mb-1.5">
                  Custom Increment (৳)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min="0"
                  step="1"
                  value={incrementInput}
                  onChange={(e) => setIncrementInput(e.target.value)}
                  placeholder="0 = off"
                  className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2.5 py-2 font-mono tabular-nums text-xs text-[var(--text-primary)]"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              <motion.button
                type="button"
                whileTap={prefersReduced ? undefined : TACTILE_TAP}
                transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                onClick={handleResetCashOut}
                className="ld-glass-control inline-flex items-center gap-1.5 rounded-lg border border-[var(--input-border)] px-3.5 py-2 text-xs font-medium text-[var(--text-strong)] hover:bg-[var(--surface-hover)] cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </motion.button>
              <motion.button
                type="button"
                whileTap={prefersReduced ? undefined : TACTILE_TAP}
                transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                onClick={() => void handleCopyCashOut()}
                className="ld-glass-primary inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-medium text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] transition-colors cursor-pointer"
              >
                {copiedCashOut ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedCashOut ? 'Copied Result' : 'Copy Result'}
              </motion.button>
            </div>
          </section>

          {/* Breakdown & Formula */}
          <section className="calc-surface ld-frosted-surface lg:col-span-3 rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-3 pb-4 border-b border-[var(--border-muted)]">
              <div className="min-w-0">
                <p className="text-xs text-[var(--text-secondary)]">
                  Maximum Cash-Out Amount
                </p>
                <div className="mt-1 flex h-[48px] items-center overflow-x-auto overflow-y-hidden no-scrollbar font-mono tabular-nums text-[clamp(2rem,4.5vw,3rem)] font-bold leading-none whitespace-nowrap text-[var(--accent-teal)]">
                  {fmtTaka(cashOutResult.cashOutAmount)}
                </div>
              </div>
              <div className="text-right text-xs text-[var(--text-secondary)]">
                Effective fee rate:{' '}
                <span className="font-mono tabular-nums font-semibold text-[var(--text-primary)]">
                  {cashOutResult.effectiveRatePercent}%
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="ld-inner-tile rounded-lg bg-[var(--surface-elevated)] p-3.5">
                <p className="text-[var(--text-secondary)]">Available Balance</p>
                <p className="mt-1 font-mono tabular-nums text-base font-semibold text-[var(--text-primary)]">
                  {fmtTaka(cashOutResult.availableBalance)}
                </p>
              </div>
              <div className="ld-inner-tile rounded-lg bg-[var(--surface-elevated)] p-3.5">
                <p className="text-[var(--text-secondary)]">Estimated Charge</p>
                <p className="mt-1 font-mono tabular-nums text-base font-semibold text-[var(--accent-amber)]">
                  {fmtTaka(cashOutResult.estimatedCharge)}
                </p>
              </div>
              <div className="ld-inner-tile rounded-lg bg-[var(--surface-elevated)] p-3.5">
                <p className="text-[var(--text-secondary)]">Total Deducted</p>
                <p className="mt-1 font-mono tabular-nums text-base font-semibold text-[var(--text-primary)]">
                  {fmtTaka(cashOutResult.totalDeducted)}
                </p>
              </div>
              <div className="ld-inner-tile rounded-lg bg-[var(--surface-elevated)] p-3.5">
                <p className="text-[var(--text-secondary)]">Remaining Balance</p>
                <p className="mt-1 font-mono tabular-nums text-base font-semibold text-[var(--accent-teal)]">
                  {fmtTaka(cashOutResult.remainingBalance)}
                </p>
              </div>
            </div>

            <div className="ld-inner-tile rounded-lg border border-[var(--border-muted)] bg-[var(--app-background)] p-4 space-y-1.5">
              <p className="text-xs font-semibold text-[var(--text-primary)]">
                Calculation Formula
              </p>
              <p className="font-mono text-xs text-[var(--text-strong)] leading-relaxed break-words">
                {cashOutResult.formulaText}
              </p>
            </div>
          </section>
        </motion.div>
      )}
      </AnimatePresence>
    </div>
  );
});

CalculatorModule.displayName = 'CalculatorModule';
