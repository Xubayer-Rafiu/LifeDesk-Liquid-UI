import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { animate, useReducedMotion } from 'motion/react';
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
import { EASE_APPLE } from '../../lib/motion';

// Controlled, zero-bounce glide transition for button-triggered reordering (280ms).
const REORDER_DURATION_S = 0.28;
const ENTER_DURATION_S = 0.22;

const MAX_BOTTOM_NAV_SLOTS = 4;

interface ActiveAnimation {
  token: number;
  el: HTMLElement;
  controls: ReturnType<typeof animate>;
}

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
  const activeKey = activeItems.join(',');
  const dockSlots = Array.from(
    { length: MAX_BOTTOM_NAV_SLOTS },
    (_, slotIndex) => activeItems[slotIndex] ?? null
  );
  const overflowItems = activeItems.slice(MAX_BOTTOM_NAV_SLOTS);
  const availableItems = ALL_BOTTOM_NAV_ROUTES.filter((id) => !activeItems.includes(id));
  const dockFull = activeItems.length >= MAX_BOTTOM_NAV_SLOTS;
  const visibleCount = Math.min(activeItems.length, MAX_BOTTOM_NAV_SLOTS);

  const [draggingId, setDraggingId] = useState<AppRoute | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const activeRef = useRef<AppRoute[]>(activeItems);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const pendingFlipRef = useRef<Map<AppRoute, { left: number; top: number }> | null>(null);
  const movedIdRef = useRef<AppRoute | null>(null);
  const activeAnimsRef = useRef<Map<AppRoute, ActiveAnimation>>(new Map());
  const animTokenRef = useRef(0);

  const isDefault =
    activeItems.length === DEFAULT_BOTTOM_NAV_ITEMS.length &&
    activeItems.every((id, idx) => id === DEFAULT_BOTTOM_NAV_ITEMS[idx]);

  const cancelAnimations = () => {
    for (const entry of activeAnimsRef.current.values()) {
      entry.controls.stop();
      entry.el.style.transform = '';
      entry.el.style.opacity = '';
      entry.el.style.zIndex = '';
    }
    activeAnimsRef.current.clear();
  };

  // Capture current on-screen visual coordinates (relative to the dock grid)
  // before state changes. Preserves the initial snapshot across same-tick batched ops.
  const capturePositions = () => {
    if (prefersReduced || draggingId !== null || pendingFlipRef.current !== null) return;
    const gridEl = gridRef.current;
    if (!gridEl) return;
    const containerRect = gridEl.getBoundingClientRect();
    const map = new Map<AppRoute, { left: number; top: number }>();
    const slots = gridEl.querySelectorAll<HTMLElement>('[data-bottom-sort-id]');
    for (const slot of slots) {
      const id = slot.dataset.bottomSortId as AppRoute | undefined;
      if (!id) continue;
      const rect = slot.getBoundingClientRect();
      map.set(id, {
        left: rect.left - containerRect.left,
        top: rect.top - containerRect.top,
      });
    }
    pendingFlipRef.current = map;
  };

  useEffect(() => {
    activeRef.current = activeItems;
  }, [activeKey]);

  useEffect(() => () => cancelAnimations(), []);

  useLayoutEffect(() => {
    const prevRects = pendingFlipRef.current;
    const movedId = movedIdRef.current;
    pendingFlipRef.current = null;
    movedIdRef.current = null;

    cancelAnimations();

    if (!prevRects || prefersReduced || draggingId !== null) return;
    const gridEl = gridRef.current;
    if (!gridEl) return;

    const containerRect = gridEl.getBoundingClientRect();
    const slots = gridEl.querySelectorAll<HTMLElement>('[data-bottom-sort-id]');

    for (const slot of slots) {
      const id = slot.dataset.bottomSortId as AppRoute | undefined;
      if (!id) continue;
      const prev = prevRects.get(id);
      const token = ++animTokenRef.current;

      if (!prev) {
        // Newly added dock item: subtle opacity fade inside its static grid cell.
        const controls = animate(
          slot,
          { opacity: [0, 1] },
          {
            duration: ENTER_DURATION_S,
            ease: EASE_APPLE,
            onComplete: () => {
              const current = activeAnimsRef.current.get(id);
              if (current && current.token === token) {
                slot.style.opacity = '';
                activeAnimsRef.current.delete(id);
              }
            },
          }
        );
        activeAnimsRef.current.set(id, { token, el: slot, controls });
        continue;
      }

      const nextRect = slot.getBoundingClientRect();
      const dx = prev.left - (nextRect.left - containerRect.left);
      const dy = prev.top - (nextRect.top - containerRect.top);
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;

      if (id === movedId) {
        slot.style.zIndex = '10';
      }

      const controls = animate(
        slot,
        {
          transform: [
            `translate3d(${dx}px, ${dy}px, 0)`,
            'translate3d(0px, 0px, 0)',
          ],
        },
        {
          duration: REORDER_DURATION_S,
          ease: EASE_APPLE,
          onComplete: () => {
            const current = activeAnimsRef.current.get(id);
            if (current && current.token === token) {
              slot.style.transform = '';
              slot.style.zIndex = '';
              activeAnimsRef.current.delete(id);
            }
          },
        }
      );

      activeAnimsRef.current.set(id, { token, el: slot, controls });
    }
  }, [activeKey, prefersReduced, draggingId]);

  const commitItems = (nextRaw: AppRoute[]) => {
    const next = normalizeBottomNavItems(nextRaw);
    activeRef.current = next;
    onChangeRef.current(next);
  };

  useEffect(() => {
    if (!draggingId) return;

    const handlePointerMove = (ev: PointerEvent) => {
      const gridEl = gridRef.current;
      if (!gridEl) return;

      const list = activeRef.current;
      const fromIdx = list.indexOf(draggingId);
      if (fromIdx === -1 || fromIdx >= MAX_BOTTOM_NAV_SLOTS) return;

      // Hit-test directly against static slot bounding rects (animations are stopped during drag).
      const slots = gridEl.querySelectorAll<HTMLElement>('[data-bottom-sort-id]');
      let targetId: AppRoute | null = null;
      for (const slot of slots) {
        const candidateId = slot.dataset.bottomSortId as AppRoute | undefined;
        if (!candidateId || candidateId === draggingId) continue;

        const rect = slot.getBoundingClientRect();
        if (
          ev.clientX >= rect.left &&
          ev.clientX <= rect.right &&
          ev.clientY >= rect.top &&
          ev.clientY <= rect.bottom
        ) {
          targetId = candidateId;
          break;
        }
      }

      if (!targetId) return;
      const toIdx = list.indexOf(targetId);
      if (toIdx === -1 || toIdx >= MAX_BOTTOM_NAV_SLOTS || toIdx === fromIdx) return;

      const next = [...list];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      commitItems(next);
    };

    const stopDrag = () => setDraggingId(null);

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerup', stopDrag);
    window.addEventListener('pointercancel', stopDrag);
    window.addEventListener('blur', stopDrag);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', stopDrag);
      window.removeEventListener('pointercancel', stopDrag);
      window.removeEventListener('blur', stopDrag);
    };
  }, [draggingId]);

  const handleMove = (id: AppRoute, delta: -1 | 1) => {
    const current = activeRef.current;
    const fromIdx = current.indexOf(id);
    const maxIndex = Math.min(current.length, MAX_BOTTOM_NAV_SLOTS) - 1;
    if (fromIdx === -1 || fromIdx > maxIndex) return;
    const nextIndex = fromIdx + delta;
    if (nextIndex < 0 || nextIndex > maxIndex) return;
    capturePositions();
    movedIdRef.current = id;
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
    capturePositions();
    movedIdRef.current = null;
    commitItems(next);
  };

  const handleAdd = (id: AppRoute) => {
    const current = activeRef.current;
    if (current.length >= MAX_BOTTOM_NAV_SLOTS) return;
    if (current.includes(id)) return;
    capturePositions();
    movedIdRef.current = null;
    commitItems([...current, id]);
  };

  const handleRestore = () => {
    if (isDefault) return;
    capturePositions();
    movedIdRef.current = null;
    commitItems([...DEFAULT_BOTTOM_NAV_ITEMS]);
  };

  return (
    <div className="flex flex-1 flex-col gap-3">
      <div className="flex items-center justify-between gap-2 border-t border-[var(--border-muted)]/70 pt-2.5">
        <span className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-secondary)]">
          Dock Slots · {visibleCount}/{MAX_BOTTOM_NAV_SLOTS}
        </span>
        <button
          type="button"
          disabled={isDefault}
          onClick={handleRestore}
          className="inline-flex h-7 items-center gap-1.5 rounded-md border border-[var(--input-border)] px-2.5 text-[11px] font-medium text-[var(--text-strong)] transition-[background-color,border-color,opacity,transform] [transition-duration:var(--duration-fast)] [transition-timing-function:var(--ease-apple-out)] hover:bg-[var(--surface-hover)] active:scale-[0.97] disabled:opacity-40 disabled:hover:bg-transparent disabled:active:scale-100 disabled:cursor-not-allowed cursor-pointer shrink-0"
        >
          <RotateCcw className="h-3 w-3" />
          Restore Default
        </button>
      </div>

      {/* Visual Four-Slot Dock */}
      <div className="rounded-xl border border-[var(--border-muted)] bg-[var(--app-background)]/75 p-2.5 space-y-2">
        <div
          ref={gridRef}
          role="list"
          aria-label="Bottom navigation dock slots"
          className="relative grid grid-cols-2 sm:grid-cols-4 gap-2"
        >
          {dockSlots.map((id, slotIndex) => {
            if (!id) {
              return (
                <div
                  key={`empty-${slotIndex}`}
                  role="listitem"
                  aria-label={`Slot ${slotIndex + 1}: empty`}
                  className="flex min-h-[104px] flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-[var(--border-muted)] bg-[var(--surface-elevated)]/25 px-2 py-2.5 text-center"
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
                </div>
              );
            }

            const meta = SECTION_META[id];
            const isOnlyOne = activeItems.length <= 1;
            const isDragging = draggingId === id;

            return (
              <div
                key={id}
                role="listitem"
                data-bottom-sort-id={id}
                className={`relative flex min-h-[104px] flex-col justify-between gap-2 rounded-lg border p-2 select-none transition-[border-color,background-color,box-shadow] [transition-duration:var(--duration-fast)] [transition-timing-function:var(--ease-apple-out)] ${
                  isDragging
                    ? 'border-[var(--accent-primary)]/65 bg-[var(--surface-card)] shadow-md z-20'
                    : 'border-[var(--border-muted)] bg-[var(--surface-card)] hover:border-[var(--input-border)] z-0'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onPointerDown={(e) => {
                        e.preventDefault();
                        pendingFlipRef.current = null;
                        movedIdRef.current = null;
                        cancelAnimations();
                        setDraggingId(id);
                      }}
                      style={{ touchAction: 'none' }}
                      title="Drag to reorder"
                      aria-label={`Drag to reorder ${meta.label}`}
                      className="flex h-5 w-4 items-center justify-center rounded text-[var(--text-secondary)]/55 hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] cursor-grab active:cursor-grabbing"
                    >
                      <GripVertical className="h-3 w-3" />
                    </button>
                    <span className="font-mono tabular-nums text-[10px] font-medium text-[var(--text-secondary)]">
                      {slotIndex + 1}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={isOnlyOne}
                    onClick={() => handleRemove(id)}
                    aria-label={`Remove ${meta.label} from bottom navigation dock`}
                    title={isOnlyOne ? 'At least one shortcut is required' : `Remove ${meta.label}`}
                    className="flex h-5 w-5 items-center justify-center rounded text-[var(--text-secondary)] transition-[background-color,color,opacity,transform] [transition-duration:var(--duration-press)] hover:bg-[var(--color-error-soft)] hover:text-[var(--color-error-text)] active:scale-[0.9] disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-[var(--text-secondary)] disabled:active:scale-100 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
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
                  <button
                    type="button"
                    disabled={slotIndex === 0}
                    onClick={() => handleMove(id, -1)}
                    aria-label={`Move ${meta.label} left`}
                    title="Move left"
                    className="flex h-5 w-6 items-center justify-center rounded border border-[var(--border-muted)] bg-[var(--app-background)]/75 text-[var(--text-strong)] transition-[background-color,border-color,opacity,transform] [transition-duration:var(--duration-press)] hover:bg-[var(--surface-hover)] active:scale-[0.92] disabled:opacity-25 disabled:hover:bg-[var(--app-background)]/75 disabled:active:scale-100 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <ArrowLeft className="h-2.5 w-2.5" />
                  </button>
                  <button
                    type="button"
                    disabled={slotIndex >= visibleCount - 1}
                    onClick={() => handleMove(id, 1)}
                    aria-label={`Move ${meta.label} right`}
                    title="Move right"
                    className="flex h-5 w-6 items-center justify-center rounded border border-[var(--border-muted)] bg-[var(--app-background)]/75 text-[var(--text-strong)] transition-[background-color,border-color,opacity,transform] [transition-duration:var(--duration-press)] hover:bg-[var(--surface-hover)] active:scale-[0.92] disabled:opacity-25 disabled:hover:bg-[var(--app-background)]/75 disabled:active:scale-100 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <ArrowRight className="h-2.5 w-2.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-[var(--border-muted)]/60 pt-2 text-[10px] text-[var(--text-secondary)]">
          <span>Mobile dock preview</span>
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
          {availableItems.map((id) => {
            const meta = SECTION_META[id];
            return (
              <button
                key={id}
                type="button"
                disabled={dockFull}
                onClick={() => handleAdd(id)}
                aria-label={
                  dockFull
                    ? `${meta.label} unavailable — all 4 dock slots are occupied`
                    : `Add ${meta.label} to bottom navigation dock`
                }
                title={dockFull ? 'Remove a pinned shortcut to free a slot' : `Add ${meta.label}`}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-muted)] bg-[var(--app-background)]/75 px-2.5 text-xs font-medium text-[var(--text-primary)] transition-[background-color,border-color,color,opacity,transform] [transition-duration:var(--duration-fast)] [transition-timing-function:var(--ease-apple-out)] hover:border-[var(--accent-primary)]/50 hover:bg-[var(--surface-hover)]/65 active:scale-[0.96] disabled:opacity-45 disabled:hover:border-[var(--border-muted)] disabled:hover:bg-[var(--app-background)]/75 disabled:active:scale-100 disabled:cursor-not-allowed cursor-pointer"
              >
                <span className="text-[var(--text-secondary)] [&>svg]:h-3.5 [&>svg]:w-3.5">
                  {meta.icon}
                </span>
                <span>{meta.shortLabel}</span>
                {!dockFull && (
                  <Plus className="h-3 w-3 text-[var(--accent-primary)] dark:text-[var(--accent-secondary)]" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      <p className="mt-auto pt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
        Removed shortcuts stay accessible in the mobile More menu and sidebar.
      </p>
    </div>
  );
});
