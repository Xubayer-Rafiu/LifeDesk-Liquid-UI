import React from 'react';
import { Reorder, useDragControls, useReducedMotion } from 'motion/react';
import {
  ArrowDown,
  ArrowUp,
  Calculator as CalculatorIcon,
  Calendar,
  Clock,
  FileText,
  GraduationCap,
  GripVertical,
  LayoutDashboard,
  RotateCcw,
  Target,
  Wallet,
} from 'lucide-react';
import {
  DEFAULT_SIDEBAR_ORDER,
  SidebarNavRoute,
  normalizeSidebarOrder,
} from '../../types';
import { SPRING_LAYOUT } from '../../lib/motion';

interface SidebarOrderPanelProps {
  order: SidebarNavRoute[] | undefined;
  onChange: (nextOrder: SidebarNavRoute[]) => void;
}

const SECTION_META: Record<
  SidebarNavRoute,
  { label: string; description: string; icon: React.ReactNode }
> = {
  dashboard: {
    label: 'Dashboard',
    description: 'Overview widgets, quick access, and live summaries',
    icon: <LayoutDashboard className="h-4 w-4 shrink-0" />,
  },
  calendar: {
    label: 'Calendar',
    description: 'Day, week, and month events and reminders',
    icon: <Calendar className="h-4 w-4 shrink-0" />,
  },
  notes: {
    label: 'Notes',
    description: 'Folders, rich-text notes, and quick editing',
    icon: <FileText className="h-4 w-4 shrink-0" />,
  },
  clock: {
    label: 'Clock & Timers',
    description: 'World clocks, alarms, stopwatch, and countdown timers',
    icon: <Clock className="h-4 w-4 shrink-0" />,
  },
  money: {
    label: 'Money Management',
    description: 'Accounts, transactions, budgets, bills, and savings',
    icon: <Wallet className="h-4 w-4 shrink-0" />,
  },
  calculator: {
    label: 'Calculator',
    description: 'Standard, scientific, and programmer modes',
    icon: <CalculatorIcon className="h-4 w-4 shrink-0" />,
  },
  habits: {
    label: 'Habit Tracker',
    description: 'Daily habits, streaks, goals, and life areas',
    icon: <Target className="h-4 w-4 shrink-0" />,
  },
  study: {
    label: 'Study Tracker',
    description: 'Subjects, chapters, study schedule, and focus timer',
    icon: <GraduationCap className="h-4 w-4 shrink-0" />,
  },
};

interface SortableNavRowProps {
  id: SidebarNavRoute;
  index: number;
  total: number;
  prefersReduced: boolean | null;
  onMove: (index: number, delta: -1 | 1) => void;
}

const SortableNavRow: React.FC<SortableNavRowProps> = ({
  id,
  index,
  total,
  prefersReduced,
  onMove,
}) => {
  const dragControls = useDragControls();
  const meta = SECTION_META[id];

  return (
    <Reorder.Item
      value={id}
      dragListener={false}
      dragControls={dragControls}
      transition={prefersReduced ? { duration: 0 } : SPRING_LAYOUT}
      whileDrag={{
        scale: 1.012,
        boxShadow: '0 8px 22px -10px rgba(0,0,0,0.3)',
        zIndex: 20,
      }}
      className="group flex items-center justify-between gap-2 rounded-lg border border-[var(--border-muted)] bg-[var(--app-background)]/75 px-2.5 py-2 select-none transition-colors hover:border-[var(--input-border)]"
    >
      <div className="flex items-center gap-2 min-w-0 flex-1">
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            dragControls.start(e);
          }}
          style={{ touchAction: 'none' }}
          title="Drag to reorder"
          aria-label={`Drag to reorder ${meta.label}`}
          className="flex h-7 w-5 shrink-0 items-center justify-center rounded text-[var(--text-secondary)]/70 hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] cursor-grab active:cursor-grabbing"
        >
          <GripVertical className="h-3.5 w-3.5" />
        </button>

        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[var(--surface-card)] border border-[var(--border-muted)] text-[var(--accent-primary)]">
          {meta.icon}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-medium text-[var(--text-primary)] truncate">
              {meta.label}
            </span>
            <span className="font-mono tabular-nums text-[10px] text-[var(--text-secondary)] shrink-0">
              {index + 1}
            </span>
          </div>
          <p className="text-[11px] leading-snug text-[var(--text-secondary)] truncate">
            {meta.description}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          disabled={index === 0}
          onClick={() => onMove(index, -1)}
          aria-label={`Move ${meta.label} up`}
          title="Move up"
          className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-muted)] bg-[var(--surface-card)] text-[var(--text-strong)] transition-colors hover:bg-[var(--surface-hover)] hover:border-[var(--input-border)] disabled:opacity-30 disabled:hover:bg-[var(--surface-card)] disabled:cursor-not-allowed cursor-pointer"
        >
          <ArrowUp className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          disabled={index === total - 1}
          onClick={() => onMove(index, 1)}
          aria-label={`Move ${meta.label} down`}
          title="Move down"
          className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-muted)] bg-[var(--surface-card)] text-[var(--text-strong)] transition-colors hover:bg-[var(--surface-hover)] hover:border-[var(--input-border)] disabled:opacity-30 disabled:hover:bg-[var(--surface-card)] disabled:cursor-not-allowed cursor-pointer"
        >
          <ArrowDown className="h-3.5 w-3.5" />
        </button>
      </div>
    </Reorder.Item>
  );
};

export const SidebarOrderPanel: React.FC<SidebarOrderPanelProps> = ({
  order,
  onChange,
}) => {
  const prefersReduced = useReducedMotion();
  const normalized = normalizeSidebarOrder(order);
  const isDefault = normalized.every((id, idx) => id === DEFAULT_SIDEBAR_ORDER[idx]);

  const handleMove = (index: number, delta: -1 | 1) => {
    const nextIndex = index + delta;
    if (nextIndex < 0 || nextIndex >= normalized.length) return;
    const copy = [...normalized];
    const [moved] = copy.splice(index, 1);
    copy.splice(nextIndex, 0, moved);
    onChange(copy);
  };

  return (
    <div className="flex flex-1 flex-col gap-3">
      <div className="flex items-center justify-between gap-2 border-t border-[var(--border-muted)]/70 pt-3">
        <span className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-secondary)]">
          Order ({normalized.length})
        </span>
        <button
          type="button"
          disabled={isDefault}
          onClick={() => onChange([...DEFAULT_SIDEBAR_ORDER])}
          aria-label="Restore Default Order"
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--input-border)] px-2.5 text-[11px] font-medium text-[var(--text-strong)] transition-colors hover:bg-[var(--surface-hover)] disabled:opacity-40 disabled:hover:bg-transparent disabled:cursor-not-allowed cursor-pointer shrink-0"
        >
          <RotateCcw className="h-3 w-3" />
          Restore Default
        </button>
      </div>

      <Reorder.Group
        axis="y"
        values={normalized}
        onReorder={(next) => onChange(normalizeSidebarOrder(next))}
        className="space-y-1.5"
      >
        {normalized.map((id, idx) => (
          <SortableNavRow
            key={id}
            id={id}
            index={idx}
            total={normalized.length}
            prefersReduced={prefersReduced}
            onMove={handleMove}
          />
        ))}
      </Reorder.Group>

      <p className="mt-auto pt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
        Drag the grip handle or use arrows to reorder. All sections remain accessible in both desktop and mobile menus.
      </p>
    </div>
  );
};
