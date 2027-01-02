import React, { useRef, useState } from 'react';
import {
  AnimatePresence,
  LayoutGroup,
  Reorder,
  motion,
  useReducedMotion,
} from 'motion/react';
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
import { SPRING_TACTILE, SPRING_WIDGET } from '../../motion/springs';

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
    icon: <LayoutDashboard className="h-3.5 w-3.5 shrink-0" />,
  },
  calendar: {
    label: 'Calendar',
    description: 'Day, week, and month events and reminders',
    icon: <Calendar className="h-3.5 w-3.5 shrink-0" />,
  },
  notes: {
    label: 'Notes',
    description: 'Folders, rich-text notes, and quick editing',
    icon: <FileText className="h-3.5 w-3.5 shrink-0" />,
  },
  clock: {
    label: 'Clock & Timers',
    description: 'World clocks, alarms, stopwatch, and countdown timers',
    icon: <Clock className="h-3.5 w-3.5 shrink-0" />,
  },
  money: {
    label: 'Money Management',
    description: 'Accounts, transactions, budgets, bills, and savings',
    icon: <Wallet className="h-3.5 w-3.5 shrink-0" />,
  },
  calculator: {
    label: 'Calculator',
    description: 'Standard, scientific, and programmer modes',
    icon: <CalculatorIcon className="h-3.5 w-3.5 shrink-0" />,
  },
  habits: {
    label: 'Habit Tracker',
    description: 'Daily habits, streaks, goals, and life areas',
    icon: <Target className="h-3.5 w-3.5 shrink-0" />,
  },
  study: {
    label: 'Study Tracker',
    description: 'Subjects, chapters, study schedule, and focus timer',
    icon: <GraduationCap className="h-3.5 w-3.5 shrink-0" />,
  },
};

export const SidebarOrderPanel: React.FC<SidebarOrderPanelProps> = React.memo(({
  order,
  onChange,
}) => {
  const prefersReduced = useReducedMotion();
  const normalized = normalizeSidebarOrder(order);
  const isDefault = normalized.every((id, idx) => id === DEFAULT_SIDEBAR_ORDER[idx]);

  const [draggingId, setDraggingId] = useState<SidebarNavRoute | null>(null);
  const normalizedRef = useRef<SidebarNavRoute[]>(normalized);
  normalizedRef.current = normalized;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const commitOrder = (nextRaw: SidebarNavRoute[]) => {
    const next = normalizeSidebarOrder(nextRaw);
    normalizedRef.current = next;
    onChangeRef.current(next);
  };

  const handleMove = (id: SidebarNavRoute, delta: -1 | 1) => {
    const current = normalizedRef.current;
    const fromIdx = current.indexOf(id);
    if (fromIdx === -1) return;
    const nextIndex = fromIdx + delta;
    if (nextIndex < 0 || nextIndex >= current.length) return;
    const next = [...current];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(nextIndex, 0, moved);
    commitOrder(next);
  };

  const handleRestore = () => {
    if (isDefault) return;
    commitOrder([...DEFAULT_SIDEBAR_ORDER]);
  };

  return (
    <div className="flex flex-1 flex-col gap-2.5">
      <div className="flex items-center justify-between gap-2 border-t border-[var(--border-muted)]/70 pt-2.5">
        <span className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-secondary)]">
          Order · {normalized.length}
        </span>
        <motion.button
          type="button"
          disabled={isDefault}
          whileTap={prefersReduced || isDefault ? undefined : { scale: 0.96 }}
          transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={handleRestore}
          aria-label="Restore Default Order"
          className="inline-flex h-7 items-center gap-1.5 rounded-md border border-[var(--input-border)] px-2.5 text-[11px] font-medium text-[var(--text-strong)] transition-[background-color,border-color,opacity] [transition-duration:var(--duration-fast)] [transition-timing-function:var(--ease-apple-out)] hover:bg-[var(--surface-hover)] disabled:opacity-40 disabled:hover:bg-transparent disabled:cursor-not-allowed cursor-pointer shrink-0"
        >
          <RotateCcw className="h-3 w-3" />
          Restore Default
        </motion.button>
      </div>

      <LayoutGroup id="settings-sidebar-order">
        <Reorder.Group
          axis="y"
          values={normalized}
          onReorder={commitOrder}
          className="relative space-y-1"
        >
          {normalized.map((id, index) => {
            const meta = SECTION_META[id];
            const isDragging = draggingId === id;
            return (
              <Reorder.Item
                key={id}
                value={id}
                layout
                dragElastic={0.08}
                dragMomentum={false}
                transition={prefersReduced ? { duration: 0 } : SPRING_WIDGET}
                whileDrag={
                  prefersReduced
                    ? { zIndex: 30 }
                    : {
                        scale: 1.02,
                        zIndex: 30,
                        boxShadow:
                          '0 14px 30px -10px color-mix(in srgb, var(--accent-primary) 28%, rgba(15, 23, 42, 0.25)), inset 0 1px 0 var(--glass-highlight, transparent)',
                      }
                }
                onDragStart={() => setDraggingId(id)}
                onDragEnd={() => setDraggingId(null)}
                data-sidebar-sort-id={id}
                style={{ position: 'relative', touchAction: 'none' }}
                className={`group relative flex items-center justify-between gap-2 rounded-lg border px-2 py-1.5 select-none transition-[border-color,background-color] [transition-duration:var(--duration-fast)] [transition-timing-function:var(--ease-apple-out)] ${
                  isDragging
                    ? 'cursor-grabbing border-[var(--accent-primary)]/70 bg-[var(--surface-card)]'
                    : 'cursor-grab border-[var(--border-muted)]/85 bg-[var(--app-background)]/65 hover:border-[var(--input-border)]'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0 flex-1" title={meta.description}>
                  <span
                    aria-hidden="true"
                    className="flex h-6 w-4 shrink-0 items-center justify-center text-[var(--text-secondary)]/55 group-hover:text-[var(--text-primary)] transition-colors"
                  >
                    <GripVertical className="h-3.5 w-3.5" />
                  </span>

                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-[var(--border-muted)] bg-[var(--surface-card)] text-[var(--accent-primary)] dark:text-[var(--accent-secondary)]">
                    {meta.icon}
                  </span>

                  <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                    {meta.label}
                  </span>

                  <span className="ml-auto relative inline-flex h-4 min-w-[1.25rem] items-center justify-end overflow-hidden font-mono tabular-nums text-[10px] text-[var(--text-secondary)]/80 shrink-0 pr-1">
                    <AnimatePresence mode="popLayout" initial={false}>
                      <motion.span
                        key={index + 1}
                        initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 4 }}
                        transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                      >
                        {index + 1}
                      </motion.span>
                    </AnimatePresence>
                  </span>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <motion.button
                    type="button"
                    disabled={index === 0}
                    whileTap={prefersReduced || index === 0 ? undefined : { scale: 0.92 }}
                    transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => handleMove(id, -1)}
                    aria-label={`Move ${meta.label} up`}
                    title="Move up"
                    className="flex h-6 w-6 items-center justify-center rounded-md border border-[var(--border-muted)] bg-[var(--surface-card)] text-[var(--text-strong)] transition-[background-color,border-color,opacity] [transition-duration:var(--duration-press)] [transition-timing-function:var(--ease-apple-out)] hover:bg-[var(--surface-hover)] hover:border-[var(--input-border)] disabled:opacity-30 disabled:hover:bg-[var(--surface-card)] disabled:cursor-not-allowed cursor-pointer"
                  >
                    <ArrowUp className="h-3 w-3" />
                  </motion.button>
                  <motion.button
                    type="button"
                    disabled={index === normalized.length - 1}
                    whileTap={
                      prefersReduced || index === normalized.length - 1
                        ? undefined
                        : { scale: 0.92 }
                    }
                    transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => handleMove(id, 1)}
                    aria-label={`Move ${meta.label} down`}
                    title="Move down"
                    className="flex h-6 w-6 items-center justify-center rounded-md border border-[var(--border-muted)] bg-[var(--surface-card)] text-[var(--text-strong)] transition-[background-color,border-color,opacity] [transition-duration:var(--duration-press)] [transition-timing-function:var(--ease-apple-out)] hover:bg-[var(--surface-hover)] hover:border-[var(--input-border)] disabled:opacity-30 disabled:hover:bg-[var(--surface-card)] disabled:cursor-not-allowed cursor-pointer"
                  >
                    <ArrowDown className="h-3 w-3" />
                  </motion.button>
                </div>
              </Reorder.Item>
            );
          })}
        </Reorder.Group>
      </LayoutGroup>

      <p className="mt-auto pt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
        Drag any row or use arrows to reorder. Changes update desktop and mobile menus immediately.
      </p>
    </div>
  );
});
