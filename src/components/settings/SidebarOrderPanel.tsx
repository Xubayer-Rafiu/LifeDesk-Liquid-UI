import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { animate, useReducedMotion } from 'motion/react';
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
import { EASE_APPLE } from '../../lib/motion';

// Controlled, zero-bounce glide transition for button-triggered reordering (280ms).
const REORDER_DURATION_S = 0.28;

interface ActiveAnimation {
  token: number;
  el: HTMLElement;
  controls: ReturnType<typeof animate>;
}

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
  const orderKey = normalized.join(',');
  const isDefault = normalized.every((id, idx) => id === DEFAULT_SIDEBAR_ORDER[idx]);

  const [draggingId, setDraggingId] = useState<SidebarNavRoute | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);
  const draggedHeightRef = useRef<number>(38);
  const normalizedRef = useRef<SidebarNavRoute[]>(normalized);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const pendingFlipRef = useRef<Map<SidebarNavRoute, { left: number; top: number }> | null>(null);
  const movedIdRef = useRef<SidebarNavRoute | null>(null);
  const activeAnimsRef = useRef<Map<SidebarNavRoute, ActiveAnimation>>(new Map());
  const animTokenRef = useRef(0);

  const cancelAnimations = () => {
    for (const entry of activeAnimsRef.current.values()) {
      entry.controls.stop();
      entry.el.style.transform = '';
      entry.el.style.zIndex = '';
    }
    activeAnimsRef.current.clear();
  };

  // Capture current on-screen visual coordinates (relative to the list container)
  // before state changes. Preserves the initial snapshot across same-tick batched clicks.
  const capturePositions = () => {
    if (prefersReduced || draggingId !== null || pendingFlipRef.current !== null) return;
    const listEl = listRef.current;
    if (!listEl) return;
    const containerRect = listEl.getBoundingClientRect();
    const map = new Map<SidebarNavRoute, { left: number; top: number }>();
    const rows = listEl.querySelectorAll<HTMLElement>('[data-sidebar-sort-id]');
    for (const row of rows) {
      const id = row.dataset.sidebarSortId as SidebarNavRoute | undefined;
      if (!id) continue;
      const rect = row.getBoundingClientRect();
      map.set(id, {
        left: rect.left - containerRect.left,
        top: rect.top - containerRect.top,
      });
    }
    pendingFlipRef.current = map;
  };

  useEffect(() => {
    normalizedRef.current = normalized;
  }, [orderKey]);

  useEffect(() => () => cancelAnimations(), []);

  useLayoutEffect(() => {
    const prevRects = pendingFlipRef.current;
    const movedId = movedIdRef.current;
    pendingFlipRef.current = null;
    movedIdRef.current = null;

    cancelAnimations();

    if (!prevRects || prefersReduced || draggingId !== null) return;
    const listEl = listRef.current;
    if (!listEl) return;

    const containerRect = listEl.getBoundingClientRect();
    const rows = listEl.querySelectorAll<HTMLElement>('[data-sidebar-sort-id]');

    for (const row of rows) {
      const id = row.dataset.sidebarSortId as SidebarNavRoute | undefined;
      if (!id) continue;
      const prev = prevRects.get(id);
      if (!prev) continue;

      const nextRect = row.getBoundingClientRect();
      const dx = prev.left - (nextRect.left - containerRect.left);
      const dy = prev.top - (nextRect.top - containerRect.top);
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;

      const token = ++animTokenRef.current;
      if (id === movedId) {
        row.style.zIndex = '10';
      }

      const controls = animate(
        row,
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
              row.style.transform = '';
              row.style.zIndex = '';
              activeAnimsRef.current.delete(id);
            }
          },
        }
      );

      activeAnimsRef.current.set(id, { token, el: row, controls });
    }
  }, [orderKey, prefersReduced, draggingId]);

  const commitOrder = (nextRaw: SidebarNavRoute[]) => {
    const next = normalizeSidebarOrder(nextRaw);
    normalizedRef.current = next;
    onChangeRef.current(next);
  };

  useEffect(() => {
    if (!draggingId) return;

    const handlePointerMove = (ev: PointerEvent) => {
      const listEl = listRef.current;
      if (!listEl) return;

      const list = normalizedRef.current;
      const fromIdx = list.indexOf(draggingId);
      if (fromIdx === -1) return;

      const rows = listEl.querySelectorAll<HTMLElement>('[data-sidebar-sort-id]');
      let targetId: SidebarNavRoute | null = null;
      const draggedH = draggedHeightRef.current;

      // Static row rects (all animations are stopped during drag) with a
      // symmetric threshold to prevent oscillation on variable row heights.
      for (const row of rows) {
        const candidateId = row.dataset.sidebarSortId as SidebarNavRoute | undefined;
        if (!candidateId || candidateId === draggingId) continue;

        const candidateIdx = list.indexOf(candidateId);
        if (candidateIdx === -1) continue;

        const rect = row.getBoundingClientRect();
        if (ev.clientY < rect.top || ev.clientY > rect.bottom) continue;

        const threshold = Math.min(draggedH, rect.height) * 0.5;
        if (candidateIdx > fromIdx && ev.clientY >= rect.bottom - threshold) {
          targetId = candidateId;
          break;
        }
        if (candidateIdx < fromIdx && ev.clientY <= rect.top + threshold) {
          targetId = candidateId;
          break;
        }
      }

      if (!targetId) return;
      const toIdx = list.indexOf(targetId);
      if (toIdx === -1 || toIdx === fromIdx) return;

      const next = [...list];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      commitOrder(next);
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

  const handleMove = (id: SidebarNavRoute, delta: -1 | 1) => {
    const current = normalizedRef.current;
    const fromIdx = current.indexOf(id);
    if (fromIdx === -1) return;
    const nextIndex = fromIdx + delta;
    if (nextIndex < 0 || nextIndex >= current.length) return;
    capturePositions();
    movedIdRef.current = id;
    const next = [...current];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(nextIndex, 0, moved);
    commitOrder(next);
  };

  const handleRestore = () => {
    if (isDefault) return;
    capturePositions();
    movedIdRef.current = null;
    commitOrder([...DEFAULT_SIDEBAR_ORDER]);
  };

  return (
    <div className="flex flex-1 flex-col gap-2.5">
      <div className="flex items-center justify-between gap-2 border-t border-[var(--border-muted)]/70 pt-2.5">
        <span className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-secondary)]">
          Order · {normalized.length}
        </span>
        <button
          type="button"
          disabled={isDefault}
          onClick={handleRestore}
          aria-label="Restore Default Order"
          className="inline-flex h-7 items-center gap-1.5 rounded-md border border-[var(--input-border)] px-2.5 text-[11px] font-medium text-[var(--text-strong)] transition-[background-color,border-color,opacity,transform] [transition-duration:var(--duration-fast)] [transition-timing-function:var(--ease-apple-out)] hover:bg-[var(--surface-hover)] active:scale-[0.97] disabled:opacity-40 disabled:hover:bg-transparent disabled:active:scale-100 disabled:cursor-not-allowed cursor-pointer shrink-0"
        >
          <RotateCcw className="h-3 w-3" />
          Restore Default
        </button>
      </div>

      <ul ref={listRef} className="relative space-y-1">
        {normalized.map((id, index) => {
          const meta = SECTION_META[id];
          const isDragging = draggingId === id;
          return (
            <li
              key={id}
              data-sidebar-sort-id={id}
              className={`group relative flex items-center justify-between gap-2 rounded-lg border px-2 py-1.5 select-none transition-[border-color,background-color,box-shadow] [transition-duration:var(--duration-fast)] [transition-timing-function:var(--ease-apple-out)] ${
                isDragging
                  ? 'border-[var(--accent-primary)]/65 bg-[var(--surface-card)] shadow-md z-20'
                  : 'border-[var(--border-muted)]/85 bg-[var(--app-background)]/65 hover:border-[var(--input-border)] z-0'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0 flex-1" title={meta.description}>
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    pendingFlipRef.current = null;
                    movedIdRef.current = null;
                    cancelAnimations();
                    const rowEl = e.currentTarget.closest<HTMLElement>('[data-sidebar-sort-id]');
                    if (rowEl) {
                      draggedHeightRef.current = rowEl.getBoundingClientRect().height || 38;
                    }
                    setDraggingId(id);
                  }}
                  style={{ touchAction: 'none' }}
                  title="Drag to reorder"
                  aria-label={`Drag to reorder ${meta.label}`}
                  className="flex h-6 w-4 shrink-0 items-center justify-center rounded text-[var(--text-secondary)]/60 hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] cursor-grab active:cursor-grabbing"
                >
                  <GripVertical className="h-3.5 w-3.5" />
                </button>

                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-[var(--border-muted)] bg-[var(--surface-card)] text-[var(--accent-primary)] dark:text-[var(--accent-secondary)]">
                  {meta.icon}
                </span>

                <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                  {meta.label}
                </span>
                <span className="ml-auto font-mono tabular-nums text-[10px] text-[var(--text-secondary)]/75 shrink-0 pr-1">
                  {index + 1}
                </span>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  disabled={index === 0}
                  onClick={() => handleMove(id, -1)}
                  aria-label={`Move ${meta.label} up`}
                  title="Move up"
                  className="flex h-6 w-6 items-center justify-center rounded-md border border-[var(--border-muted)] bg-[var(--surface-card)] text-[var(--text-strong)] transition-[background-color,border-color,opacity,transform] [transition-duration:var(--duration-press)] [transition-timing-function:var(--ease-apple-out)] hover:bg-[var(--surface-hover)] hover:border-[var(--input-border)] active:scale-[0.93] disabled:opacity-30 disabled:hover:bg-[var(--surface-card)] disabled:active:scale-100 disabled:cursor-not-allowed cursor-pointer"
                >
                  <ArrowUp className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  disabled={index === normalized.length - 1}
                  onClick={() => handleMove(id, 1)}
                  aria-label={`Move ${meta.label} down`}
                  title="Move down"
                  className="flex h-6 w-6 items-center justify-center rounded-md border border-[var(--border-muted)] bg-[var(--surface-card)] text-[var(--text-strong)] transition-[background-color,border-color,opacity,transform] [transition-duration:var(--duration-press)] [transition-timing-function:var(--ease-apple-out)] hover:bg-[var(--surface-hover)] hover:border-[var(--input-border)] active:scale-[0.93] disabled:opacity-30 disabled:hover:bg-[var(--surface-card)] disabled:active:scale-100 disabled:cursor-not-allowed cursor-pointer"
                >
                  <ArrowDown className="h-3 w-3" />
                </button>
              </div>
            </li>
          );
        })}
      </ul>

      <p className="mt-auto pt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
        Use arrows or drag handles to reorder. Changes update desktop and mobile menus immediately.
      </p>
    </div>
  );
});
