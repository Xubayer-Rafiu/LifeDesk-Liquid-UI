import React, { useRef, useState } from 'react';
import {
  AnimatePresence,
  LayoutGroup,
  Reorder,
  motion,
  useReducedMotion,
} from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Calculator as CalculatorIcon,
  Calendar,
  Clock,
  FileText,
  GraduationCap,
  GripVertical,
  LayoutDashboard,
  MoreHorizontal,
  Plus,
  RotateCcw,
  Settings as SettingsIcon,
  Target,
  Wallet,
  X,
} from 'lucide-react';
import {
  ALL_BOTTOM_NAV_ROUTES,
  AppRoute,
  DEFAULT_BOTTOM_NAV_ITEMS,
  normalizeBottomNavItems,
} from '../../types';
import { SPRING_TACTILE, SPRING_WIDGET } from '../../motion/springs';

const MAX_BOTTOM_NAV_SLOTS = 4;

interface BottomNavOrderPanelProps {
  items: AppRoute[] | undefined;
  onChange: (nextItems: AppRoute[]) => void;
}

const SECTION_META: Record<
  AppRoute,
  { label: string; shortLabel: string; description: string; icon: React.ReactNode }
> = {
  dashboard: {
    label: 'Dashboard',
    shortLabel: 'Home',
    description: 'Overview widgets, quick access, and live summaries',
    icon: <LayoutDashboard className="h-4 w-4 shrink-0" />,
  },
  calendar: {
    label: 'Calendar',
    shortLabel: 'Calendar',
    description: 'Day, week, and month events and reminders',
    icon: <Calendar className="h-4 w-4 shrink-0" />,
  },
  notes: {
    label: 'Notes',
    shortLabel: 'Notes',
    description: 'Folders, rich-text notes, and quick editing',
    icon: <FileText className="h-4 w-4 shrink-0" />,
  },
  clock: {
    label: 'Clock & Timers',
    shortLabel: 'Clock',
    description: 'World clocks, alarms, stopwatch, and countdown timers',
    icon: <Clock className="h-4 w-4 shrink-0" />,
  },
  money: {
    label: 'Money Management',
    shortLabel: 'Money',
    description: 'Accounts, transactions, budgets, bills, and savings',
    icon: <Wallet className="h-4 w-4 shrink-0" />,
  },
  calculator: {
    label: 'Calculator',
    shortLabel: 'Calc',
    description: 'Standard arithmetic and cash-out charge calculator',
    icon: <CalculatorIcon className="h-4 w-4 shrink-0" />,
  },
  habits: {
    label: 'Habit Tracker',
    shortLabel: 'Habits',
    description: 'Daily habits, streaks, goals, and life areas',
    icon: <Target className="h-4 w-4 shrink-0" />,
  },
  study: {
    label: 'Study Tracker',
    shortLabel: 'Study',
    description: 'Subjects, chapters, study schedule, and focus timer',
    icon: <GraduationCap className="h-4 w-4 shrink-0" />,
  },
  settings: {
    label: 'Settings',
    shortLabel: 'Settings',
    description: 'Appearance, customization, sync, and backups',
    icon: <SettingsIcon className="h-4 w-4 shrink-0" />,
  },
};

export const BottomNavOrderPanel: React.FC<BottomNavOrderPanelProps> = React.memo(({
  items,
  onChange,
}) => {
  const prefersReduced = useReducedMotion();
  const activeItems = normalizeBottomNavItems(items);
  const visibleItems = activeItems.slice(0, MAX_BOTTOM_NAV_SLOTS);
  const overflowItems = activeItems.slice(MAX_BOTTOM_NAV_SLOTS);
  const availableItems = ALL_BOTTOM_NAV_ROUTES.filter((id) => !activeItems.includes(id));
  const dockFull = activeItems.length >= MAX_BOTTOM_NAV_SLOTS;
  const visibleCount = visibleItems.length;
  const emptySlotCount = Math.max(0, MAX_BOTTOM_NAV_SLOTS - visibleCount);

  const [draggingId, setDraggingId] = useState<AppRoute | null>(null);
  const activeRef = useRef<AppRoute[]>(activeItems);
  activeRef.current = activeItems;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const isDefault =
    activeItems.length === DEFAULT_BOTTOM_NAV_ITEMS.length &&
    activeItems.every((id, idx) => id === DEFAULT_BOTTOM_NAV_ITEMS[idx]);

  const commitItems = (nextRaw: AppRoute[]) => {
    const next = normalizeBottomNavItems(nextRaw);
    activeRef.current = next;
    onChangeRef.current(next);
  };

  const handleDockReorder = (nextVisible: AppRoute[]) => {
    const tail = activeRef.current.slice(MAX_BOTTOM_NAV_SLOTS);
    commitItems([...nextVisible, ...tail]);
  };

  const handleMove = (id: AppRoute, delta: -1 | 1) => {
    const current = activeRef.current;
    const fromIdx = current.indexOf(id);
    const maxIndex = Math.min(current.length, MAX_BOTTOM_NAV_SLOTS) - 1;
    if (fromIdx === -1 || fromIdx > maxIndex) return;
    const nextIndex = fromIdx + delta;
    if (nextIndex < 0 || nextIndex > maxIndex) return;
    const next = [...current];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(nextIndex, 0, moved);
    commitItems(next);
  };

  const handleRemove = (id: AppRoute) => {
    const current = activeRef.current;
    if (current.length <= 1) return;
    const next = current.filter((item) => item !== id);
    if (next.length === 0) return;
    commitItems(next);
  };

  const handleAdd = (id: AppRoute) => {
    const current = activeRef.current;
    if (current.length >= MAX_BOTTOM_NAV_SLOTS) return;
    if (current.includes(id)) return;
    commitItems([...current, id]);
  };

  const handleRestore = () => {
    if (isDefault) return;
    commitItems([...DEFAULT_BOTTOM_NAV_ITEMS]);
  };

  return (
    <div className="flex flex-1 flex-col gap-3">
      <div className="flex items-center justify-between gap-2 border-t border-[var(--border-muted)]/70 pt-2.5">
        <span className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-secondary)]">
          Dock Slots · {visibleCount}/{MAX_BOTTOM_NAV_SLOTS}
        </span>
        <motion.button
          type="button"
          disabled={isDefault}
          whileTap={prefersReduced || isDefault ? undefined : { scale: 0.96 }}
          transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={handleRestore}
          className="inline-flex h-7 items-center gap-1.5 rounded-md border border-[var(--input-border)] px-2.5 text-[11px] font-medium text-[var(--text-strong)] transition-[background-color,border-color,opacity] [transition-duration:var(--duration-fast)] [transition-timing-function:var(--ease-apple-out)] hover:bg-[var(--surface-hover)] disabled:opacity-40 disabled:hover:bg-transparent disabled:cursor-not-allowed cursor-pointer shrink-0"
        >
          <RotateCcw className="h-3 w-3" />
          Restore Default
        </motion.button>
      </div>

      {/* Visual Four-Slot Horizontal Dock */}
      <div className="rounded-xl border border-[var(--border-muted)] bg-[var(--app-background)]/75 p-2.5 space-y-2">
        <LayoutGroup id="bottom-nav-dock">
          <div
            role="list"
            aria-label="Bottom navigation dock slots"
            className="relative grid grid-cols-4 gap-1.5 sm:gap-2"
          >
            <Reorder.Group
              as="div"
              axis="x"
              values={visibleItems}
              onReorder={handleDockReorder}
              style={{
                gridColumn: `span ${visibleCount} / span ${visibleCount}`,
                gridTemplateColumns: `repeat(${visibleCount}, minmax(0, 1fr))`,
              }}
              className="grid gap-1.5 sm:gap-2"
            >
              <AnimatePresence mode="popLayout" initial={false}>
                {visibleItems.map((id, slotIndex) => {
                  const meta = SECTION_META[id];
                  const isOnlyOne = activeItems.length <= 1;
                  const isDragging = draggingId === id;

                  return (
                    <Reorder.Item
                      key={id}
                      as="div"
                      value={id}
                      role="listitem"
                      layout
                      dragElastic={0.08}
                      dragMomentum={false}
                      initial={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.92 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={
                        prefersReduced
                          ? { opacity: 0, transition: { duration: 0 } }
                          : { opacity: 0, scale: 0.88, transition: { duration: 0.14, ease: 'easeOut' } }
                      }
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
                      data-bottom-sort-id={id}
                      style={{ position: 'relative', touchAction: 'none' }}
                      className={`group relative flex min-h-[104px] flex-col justify-between gap-2 rounded-lg border p-1.5 sm:p-2 select-none transition-[border-color,background-color] [transition-duration:var(--duration-fast)] [transition-timing-function:var(--ease-apple-out)] ${
                        isDragging
                          ? 'cursor-grabbing border-[var(--accent-primary)]/70 bg-[var(--surface-card)]'
                          : 'cursor-grab border-[var(--border-muted)] bg-[var(--surface-card)] hover:border-[var(--input-border)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1">
                          <span
                            aria-hidden="true"
                            className="flex h-5 w-3.5 items-center justify-center text-[var(--text-secondary)]/50 group-hover:text-[var(--text-primary)] transition-colors"
                          >
                            <GripVertical className="h-3 w-3" />
                          </span>
                          <span className="relative inline-flex h-4 min-w-[0.75rem] items-center overflow-hidden font-mono tabular-nums text-[10px] font-medium text-[var(--text-secondary)]">
                            <AnimatePresence mode="popLayout" initial={false}>
                              <motion.span
                                key={slotIndex + 1}
                                initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 4 }}
                                transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                              >
                                {slotIndex + 1}
                              </motion.span>
                            </AnimatePresence>
                          </span>
                        </div>
                        <motion.button
                          type="button"
                          disabled={isOnlyOne}
                          whileTap={prefersReduced || isOnlyOne ? undefined : { scale: 0.9 }}
                          transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={() => handleRemove(id)}
                          aria-label={`Remove ${meta.label} from bottom navigation dock`}
                          title={isOnlyOne ? 'At least one shortcut is required' : `Remove ${meta.label}`}
                          className="flex h-5 w-5 items-center justify-center rounded text-[var(--text-secondary)] transition-[background-color,color,opacity] [transition-duration:var(--duration-press)] hover:bg-[var(--color-error-soft)] hover:text-[var(--color-error-text)] disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-[var(--text-secondary)] disabled:cursor-not-allowed cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                        </motion.button>
                      </div>

                      <div
                        className="flex flex-col items-center gap-1 text-center px-0.5"
                        title={meta.label}
                      >
                        <span className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-muted)] bg-[var(--app-background)]/80 text-[var(--accent-primary)] dark:text-[var(--accent-secondary)]">
                          {meta.icon}
                        </span>
                        <span className="w-full truncate text-[11px] font-semibold text-[var(--text-primary)]">
                          {meta.shortLabel}
                        </span>
                      </div>

                      <div className="flex items-center justify-center gap-1">
                        <motion.button
                          type="button"
                          disabled={slotIndex === 0}
                          whileTap={prefersReduced || slotIndex === 0 ? undefined : { scale: 0.9 }}
                          transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={() => handleMove(id, -1)}
                          aria-label={`Move ${meta.label} left`}
                          title="Move left"
                          className="flex h-5 w-6 items-center justify-center rounded border border-[var(--border-muted)] bg-[var(--app-background)]/75 text-[var(--text-strong)] transition-[background-color,border-color,opacity] [transition-duration:var(--duration-press)] hover:bg-[var(--surface-hover)] disabled:opacity-25 disabled:hover:bg-[var(--app-background)]/75 disabled:cursor-not-allowed cursor-pointer"
                        >
                          <ArrowLeft className="h-2.5 w-2.5" />
                        </motion.button>
                        <motion.button
                          type="button"
                          disabled={slotIndex >= visibleCount - 1}
                          whileTap={
                            prefersReduced || slotIndex >= visibleCount - 1
                              ? undefined
                              : { scale: 0.9 }
                          }
                          transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={() => handleMove(id, 1)}
                          aria-label={`Move ${meta.label} right`}
                          title="Move right"
                          className="flex h-5 w-6 items-center justify-center rounded border border-[var(--border-muted)] bg-[var(--app-background)]/75 text-[var(--text-strong)] transition-[background-color,border-color,opacity] [transition-duration:var(--duration-press)] hover:bg-[var(--surface-hover)] disabled:opacity-25 disabled:hover:bg-[var(--app-background)]/75 disabled:cursor-not-allowed cursor-pointer"
                        >
                          <ArrowRight className="h-2.5 w-2.5" />
                        </motion.button>
                      </div>
                    </Reorder.Item>
                  );
                })}
              </AnimatePresence>
            </Reorder.Group>

            {Array.from({ length: emptySlotCount }).map((_, emptyOffset) => {
              const slotIndex = visibleCount + emptyOffset;
              return (
                <motion.div
                  key={`empty-${slotIndex}`}
                  layout
                  initial={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={prefersReduced ? { duration: 0 } : SPRING_WIDGET}
                  role="listitem"
                  aria-label={`Slot ${slotIndex + 1}: empty`}
                  className="flex min-h-[104px] flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-[var(--border-muted)] bg-[var(--surface-elevated)]/25 px-1.5 py-2.5 text-center"
                >
                  <span className="flex h-7 w-7 items-center justify-center rounded-md border border-dashed border-[var(--border-muted)] text-[var(--text-secondary)]/55">
                    <Plus className="h-3.5 w-3.5" />
                  </span>
                  <span className="text-[11px] font-medium text-[var(--text-secondary)]/75">
                    Slot {slotIndex + 1}
                  </span>
                  <span className="text-[10px] text-[var(--text-secondary)]/60">
                    Empty
                  </span>
                </motion.div>
              );
            })}
          </div>
        </LayoutGroup>

        <div className="flex items-center justify-between gap-2 border-t border-[var(--border-muted)]/60 pt-2 text-[10px] text-[var(--text-secondary)]">
          <span>Drag any slot card or use arrows</span>
          <span className="inline-flex items-center gap-1 font-medium">
            <MoreHorizontal className="h-3 w-3" />
            More stays pinned
          </span>
        </div>
      </div>

      {/* Legacy overflow guard: never silently hide previously saved >4 items */}
      {overflowItems.length > 0 && (
        <div className="space-y-1.5 rounded-lg border border-[var(--color-warning-border)] bg-[var(--color-warning-soft)] p-2.5">
          <p className="text-[11px] font-medium text-[var(--color-warning-text)]">
            Extra saved shortcuts ({overflowItems.length}) — remove items to return to the 4-slot dock.
          </p>
          <div className="flex flex-wrap gap-1.5">
            {overflowItems.map((id) => {
              const meta = SECTION_META[id];
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleRemove(id)}
                  aria-label={`Remove extra shortcut ${meta.label}`}
                  className="inline-flex h-7 items-center gap-1.5 rounded-md border border-[var(--color-warning-border)] bg-[var(--surface-card)] px-2 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--color-error-soft)] hover:text-[var(--color-error-text)] hover:border-[var(--color-error-border)] active:scale-[0.96] cursor-pointer transition-[background-color,color,border-color,transform] [transition-duration:var(--duration-fast)]"
                >
                  {meta.shortLabel}
                  <X className="h-3 w-3" />
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Available Shortcuts Chips */}
      <div className="space-y-2 border-t border-[var(--border-muted)]/70 pt-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-secondary)]">
            Available shortcuts
          </span>
          <span
            className={`text-[11px] font-medium transition-colors duration-[var(--duration-fast)] [transition-timing-function:var(--ease-apple-out)] ${
              dockFull ? 'text-[var(--text-secondary)]' : 'text-[var(--accent-primary)] dark:text-[var(--accent-secondary)]'
            }`}
          >
            {dockFull
              ? 'Full (4/4) · remove one to swap'
              : `${MAX_BOTTOM_NAV_SLOTS - activeItems.length} slot${
                  MAX_BOTTOM_NAV_SLOTS - activeItems.length === 1 ? '' : 's'
                } open`}
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <AnimatePresence mode="popLayout" initial={false}>
            {availableItems.map((id) => {
              const meta = SECTION_META[id];
              return (
                <motion.button
                  key={id}
                  layout
                  type="button"
                  disabled={dockFull}
                  initial={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.92 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={
                    prefersReduced
                      ? { opacity: 0, transition: { duration: 0 } }
                      : { opacity: 0, scale: 0.88, transition: { duration: 0.14, ease: 'easeOut' } }
                  }
                  whileTap={prefersReduced || dockFull ? undefined : { scale: 0.96 }}
                  transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                  onClick={() => handleAdd(id)}
                  aria-label={
                    dockFull
                      ? `${meta.label} unavailable — all 4 dock slots are occupied`
                      : `Add ${meta.label} to bottom navigation dock`
                  }
                  title={dockFull ? 'Remove a pinned shortcut to free a slot' : `Add ${meta.label}`}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-muted)] bg-[var(--app-background)]/75 px-2.5 text-xs font-medium text-[var(--text-primary)] transition-[background-color,border-color,color,opacity] [transition-duration:var(--duration-fast)] [transition-timing-function:var(--ease-apple-out)] hover:border-[var(--accent-primary)]/50 hover:bg-[var(--surface-hover)]/65 disabled:opacity-45 disabled:hover:border-[var(--border-muted)] disabled:hover:bg-[var(--app-background)]/75 disabled:cursor-not-allowed cursor-pointer"
                >
                  <span className="text-[var(--text-secondary)] [&>svg]:h-3.5 [&>svg]:w-3.5">
                    {meta.icon}
                  </span>
                  <span>{meta.shortLabel}</span>
                  {!dockFull && (
                    <Plus className="h-3 w-3 text-[var(--accent-primary)] dark:text-[var(--accent-secondary)]" />
                  )}
                </motion.button>
              );
            })}
          </AnimatePresence>
        </div>
      </div>

      <p className="mt-auto pt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
        Removed shortcuts stay accessible in the mobile More menu and sidebar.
      </p>
    </div>
  );
});
