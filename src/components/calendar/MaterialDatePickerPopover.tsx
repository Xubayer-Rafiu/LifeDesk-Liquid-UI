import React, { useEffect, useMemo, useState } from 'react';
import { LayoutGroup, motion, useReducedMotion } from 'motion/react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { POPOVER_OPTIC_VARIANTS, SPRING_MODAL, SPRING_TACTILE } from '../../motion/springs';

export interface DatePickerCell {
  iso: string;
  day: number;
  inCurrentMonth: boolean;
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const WEEKDAY_SHORT = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

export function parseISODateParts(
  iso: string
): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1900 || year > 2199 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const dt = new Date(year, month - 1, day);
  if (
    Number.isNaN(dt.getTime()) ||
    dt.getFullYear() !== year ||
    dt.getMonth() !== month - 1 ||
    dt.getDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function formatISOParts(year: number, monthIndex: number, day: number): string {
  const dt = new Date(year, monthIndex, day);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function buildDatePickerGrid(
  viewYear: number,
  viewMonthIndex: number,
  firstDayOfWeek: 0 | 1 = 0
): DatePickerCell[] {
  const firstOfMonth = new Date(viewYear, viewMonthIndex, 1);
  const startOffset = (firstOfMonth.getDay() - firstDayOfWeek + 7) % 7;
  const cells: DatePickerCell[] = [];

  for (let i = 0; i < 42; i++) {
    const dt = new Date(viewYear, viewMonthIndex, 1 - startOffset + i);
    const y = dt.getFullYear();
    const m = dt.getMonth();
    const d = dt.getDate();
    cells.push({
      iso: `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
      day: d,
      inCurrentMonth: y === viewYear && m === viewMonthIndex,
    });
  }
  return cells;
}

interface MaterialDatePickerPopoverProps {
  value: string;
  todayKey: string;
  firstDayOfWeek?: 0 | 1;
  onChange: (next: string) => void;
  onSubmit: (dateStr: string) => void;
  onClose: () => void;
}

export const MaterialDatePickerPopover: React.FC<MaterialDatePickerPopoverProps> = ({
  value,
  todayKey,
  firstDayOfWeek = 0,
  onChange,
  onSubmit,
  onClose,
}) => {
  const prefersReduced = useReducedMotion();
  const initialParts =
    parseISODateParts(value) ||
    parseISODateParts(todayKey) || {
      year: new Date().getFullYear(),
      month: new Date().getMonth() + 1,
      day: new Date().getDate(),
    };

  const [viewYear, setViewYear] = useState(initialParts.year);
  const [viewMonth, setViewMonth] = useState(initialParts.month - 1);

  useEffect(() => {
    const parsed = parseISODateParts(value);
    if (parsed) {
      setViewYear(parsed.year);
      setViewMonth(parsed.month - 1);
    }
  }, [value]);

  const parsedValue = parseISODateParts(value);
  const isValid = parsedValue !== null;

  const weekdayLabels = useMemo(() => {
    if (firstDayOfWeek === 1) {
      return [...WEEKDAY_SHORT.slice(1), WEEKDAY_SHORT[0]];
    }
    return WEEKDAY_SHORT;
  }, [firstDayOfWeek]);

  const yearOptions = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const minY = Math.min(currentYear - 40, viewYear);
    const maxY = Math.max(currentYear + 25, viewYear);
    const list: number[] = [];
    for (let y = minY; y <= maxY; y++) list.push(y);
    return list;
  }, [viewYear]);

  const cells = useMemo(
    () => buildDatePickerGrid(viewYear, viewMonth, firstDayOfWeek),
    [viewYear, viewMonth, firstDayOfWeek]
  );

  const shiftMonth = (delta: -1 | 1) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  return (
    <motion.div
      key="go-to-date-popover"
      role="dialog"
      aria-label="Go to Date"
      initial={prefersReduced ? { opacity: 0 } : POPOVER_OPTIC_VARIANTS.initial}
      animate={POPOVER_OPTIC_VARIANTS.animate}
      exit={prefersReduced ? { opacity: 0 } : POPOVER_OPTIC_VARIANTS.exit}
      transition={prefersReduced ? { duration: 0 } : SPRING_MODAL}
      className="ld-popover ld-frosted-popover fixed inset-x-3 top-[6.25rem] mx-auto w-[min(19.5rem,calc(100vw-1.5rem))] sm:inset-x-auto sm:mx-0 sm:absolute sm:right-0 sm:top-[calc(100%+6px)] sm:w-[19rem] z-50 origin-top sm:origin-top-right rounded-2xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-3.5 shadow-xl"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (isValid) onSubmit(value);
        }}
        className="space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="calendar-go-to-date-input"
            className="text-xs font-semibold text-[var(--text-primary)]"
          >
            Jump to date
          </label>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onSubmit(todayKey)}
              className="rounded-md px-2 py-0.5 text-[11px] font-medium text-[var(--accent-primary)] dark:text-[var(--accent-secondary)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => onChange('')}
              disabled={!value}
              className="rounded-md px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] disabled:opacity-40 transition-colors cursor-pointer"
            >
              Clear
            </button>
          </div>
        </div>

        <input
          id="calendar-go-to-date-input"
          type="text"
          inputMode="numeric"
          autoFocus
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="YYYY-MM-DD"
          aria-label="Date in YYYY-MM-DD format"
          className="ld-inner-tile w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2.5 py-1.5 font-mono text-xs tabular-nums text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[var(--focus-ring)] focus:outline-none"
        />

        {/* Month & Year Navigation Bar */}
        <div className="flex items-center justify-between gap-1.5 pt-0.5">
          <button
            type="button"
            onClick={() => shiftMonth(-1)}
            aria-label="Previous month"
            className="ld-liquid-control ld-frosted-control flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--input-border)] bg-[var(--surface-elevated)] text-[var(--text-strong)] hover:bg-[var(--surface-hover)] cursor-pointer"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>

          <div className="flex flex-1 items-center gap-1 min-w-0">
            <select
              aria-label="Select month"
              value={viewMonth}
              onChange={(e) => setViewMonth(Number(e.target.value))}
              className="ld-liquid-control ld-frosted-control min-w-0 flex-1 rounded-lg border border-[var(--input-border)] bg-[var(--surface-elevated)] px-2 py-1 text-[11px] font-semibold text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none cursor-pointer"
            >
              {MONTH_NAMES.map((name, idx) => (
                <option
                  key={name}
                  value={idx}
                  className="bg-[var(--surface-card)] text-[var(--text-primary)]"
                >
                  {name}
                </option>
              ))}
            </select>

            <select
              aria-label="Select year"
              value={viewYear}
              onChange={(e) => setViewYear(Number(e.target.value))}
              className="ld-liquid-control ld-frosted-control w-[4.5rem] shrink-0 rounded-lg border border-[var(--input-border)] bg-[var(--surface-elevated)] px-1.5 py-1 font-mono text-[11px] font-semibold tabular-nums text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none cursor-pointer"
            >
              {yearOptions.map((y) => (
                <option
                  key={y}
                  value={y}
                  className="bg-[var(--surface-card)] text-[var(--text-primary)]"
                >
                  {y}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => shiftMonth(1)}
            aria-label="Next month"
            className="ld-liquid-control ld-frosted-control flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--input-border)] bg-[var(--surface-elevated)] text-[var(--text-strong)] hover:bg-[var(--surface-hover)] cursor-pointer"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* 7-Column Calendar Grid */}
        <div role="grid" aria-label={`${MONTH_NAMES[viewMonth]} ${viewYear}`} className="select-none">
          <div className="grid grid-cols-7 gap-0.5 pb-1 text-center text-[10px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
            {weekdayLabels.map((lbl) => (
              <div key={lbl} className="py-0.5">
                {lbl}
              </div>
            ))}
          </div>
          <LayoutGroup id="datepicker-grid-selection">
          <div className="grid grid-cols-7 gap-0.5">
            {cells.map((cell) => {
              const isSelected = value === cell.iso;
              const isToday = todayKey === cell.iso;
              return (
                <motion.button
                  key={cell.iso}
                  type="button"
                  whileTap={prefersReduced ? undefined : { scale: 0.92 }}
                  transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                  onClick={() => {
                    onChange(cell.iso);
                    if (!cell.inCurrentMonth) {
                      const p = parseISODateParts(cell.iso);
                      if (p) {
                        setViewYear(p.year);
                        setViewMonth(p.month - 1);
                      }
                    }
                  }}
                  onDoubleClick={() => onSubmit(cell.iso)}
                  aria-label={cell.iso}
                  aria-selected={isSelected}
                  className={`relative flex h-8 w-full items-center justify-center rounded-lg font-mono text-[11px] tabular-nums transition-colors cursor-pointer ${
                    isSelected
                      ? 'font-semibold text-[var(--accent-primary-fg)]'
                      : isToday
                      ? 'ring-1 ring-inset ring-[var(--accent-primary)]/70 bg-[var(--accent-primary)]/10 font-semibold text-[var(--accent-primary)] dark:text-[var(--accent-secondary)] hover:bg-[var(--accent-primary)]/18'
                      : cell.inCurrentMonth
                      ? 'text-[var(--text-primary)] hover:bg-[var(--surface-hover)]'
                      : 'text-[var(--text-secondary)] opacity-45 hover:opacity-85 hover:bg-[var(--surface-hover)]'
                  }`}
                >
                  {isSelected && (
                    <motion.span
                      layoutId="datepicker-selected-day"
                      transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                      className="ld-glass-primary absolute inset-0 rounded-lg bg-[var(--accent-primary)] shadow-xs"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10">{cell.day}</span>
                </motion.button>
              );
            })}
          </div>
          </LayoutGroup>
        </div>

        <div className="flex items-center justify-end gap-1.5 border-t border-[var(--border-muted)] pt-2">
          <button
            type="button"
            onClick={onClose}
            className="ld-liquid-control ld-frosted-control rounded-lg border border-[var(--input-border)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!isValid}
            className="ld-glass-primary rounded-lg bg-[var(--accent-primary)] px-3 py-1 text-xs font-semibold text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            Go
          </button>
        </div>
      </form>
    </motion.div>
  );
};
