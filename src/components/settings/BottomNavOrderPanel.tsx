import React, { useEffect, useRef, useState } from 'react';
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
  const activeItems = normalizeBottomNavItems(items);
  const availableItems = ALL_BOTTOM_NAV_ROUTES.filter((id) => !activeItems.includes(id));
  const [draggingId, setDraggingId] = useState<AppRoute | null>(null);
  const activeRef = useRef(activeItems);
  activeRef.current = activeItems;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const isDefault =
    activeItems.length === DEFAULT_BOTTOM_NAV_ITEMS.length &&
    activeItems.every((id, idx) => id === DEFAULT_BOTTOM_NAV_ITEMS[idx]);

  useEffect(() => {
    if (!draggingId) return;

    const handlePointerMove = (ev: PointerEvent) => {
      const el = document.elementFromPoint(ev.clientX, ev.clientY);
      const row = el?.closest<HTMLElement>('[data-bottom-sort-id]');
      const overId = row?.dataset.bottomSortId as AppRoute | undefined;
      if (!overId || overId === draggingId) return;
      const list = activeRef.current;
      const fromIdx = list.indexOf(draggingId);
      const toIdx = list.indexOf(overId);
      if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return;
      const next = [...list];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      onChangeRef.current(normalizeBottomNavItems(next));
    };

    const stopDrag = () => setDraggingId(null);

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerup', stopDrag);
    window.addEventListener('pointercancel', stopDrag);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', stopDrag);
      window.removeEventListener('pointercancel', stopDrag);
    };
  }, [draggingId]);

  const handleMove = (index: number, delta: -1 | 1) => {
    const nextIndex = index + delta;
    if (nextIndex < 0 || nextIndex >= activeItems.length) return;
    const copy = [...activeItems];
    const [moved] = copy.splice(index, 1);
    copy.splice(nextIndex, 0, moved);
    onChange(copy);
  };

  const handleRemove = (id: AppRoute) => {
    if (activeItems.length <= 1) return;
    onChange(activeItems.filter((item) => item !== id));
  };

  const handleAdd = (id: AppRoute) => {
    if (activeItems.includes(id)) return;
    onChange([...activeItems, id]);
  };

  return (
    <div className="flex flex-1 flex-col gap-3">
      <div className="flex items-center justify-between gap-2 border-t border-[var(--border-muted)]/70 pt-3">
        <span className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-secondary)]">
          Pinned ({activeItems.length})
        </span>
        <button
          type="button"
          disabled={isDefault}
          onClick={() => onChange([...DEFAULT_BOTTOM_NAV_ITEMS])}
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--input-border)] px-2.5 text-[11px] font-medium text-[var(--text-strong)] transition-colors hover:bg-[var(--surface-hover)] disabled:opacity-40 disabled:hover:bg-transparent disabled:cursor-not-allowed cursor-pointer shrink-0"
        >
          <RotateCcw className="h-3 w-3" />
          Restore Default
        </button>
      </div>

      {activeItems.length > 5 && (
        <p className="rounded-md border border-[var(--color-warning-border)] bg-[var(--color-warning-soft)] px-2.5 py-2 text-[11px] leading-snug text-[var(--color-warning-text)]">
          More than 5 shortcuts are pinned. The bottom bar will scroll horizontally on narrow screens.
        </p>
      )}

      {/* Active Bottom Bar Shortcuts */}
      <ul className="space-y-1.5">
        {activeItems.map((id, index) => {
          const meta = SECTION_META[id];
          const isLast = activeItems.length <= 1;
          const isDragging = draggingId === id;
          return (
            <li
              key={id}
              data-bottom-sort-id={id}
              className={`group flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 select-none transition-[border-color,background-color,box-shadow,transform] duration-150 ${
                isDragging
                  ? 'scale-[1.012] border-[var(--accent-primary)]/60 bg-[var(--surface-card)] shadow-lg z-20 relative'
                  : 'border-[var(--border-muted)] bg-[var(--app-background)]/75 hover:border-[var(--input-border)]'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    setDraggingId(id);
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
                  onClick={() => handleMove(index, -1)}
                  aria-label={`Move ${meta.label} up`}
                  title="Move up"
                  className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-muted)] bg-[var(--surface-card)] text-[var(--text-strong)] transition-colors hover:bg-[var(--surface-hover)] hover:border-[var(--input-border)] disabled:opacity-30 disabled:hover:bg-[var(--surface-card)] disabled:cursor-not-allowed cursor-pointer"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={index === activeItems.length - 1}
                  onClick={() => handleMove(index, 1)}
                  aria-label={`Move ${meta.label} down`}
                  title="Move down"
                  className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-muted)] bg-[var(--surface-card)] text-[var(--text-strong)] transition-colors hover:bg-[var(--surface-hover)] hover:border-[var(--input-border)] disabled:opacity-30 disabled:hover:bg-[var(--surface-card)] disabled:cursor-not-allowed cursor-pointer"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={isLast}
                  onClick={() => handleRemove(id)}
                  aria-label={`Remove ${meta.label} from bottom navigation bar`}
                  title={isLast ? 'At least one shortcut is required' : `Remove ${meta.label}`}
                  className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-muted)] bg-[var(--surface-card)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--color-error-soft)] hover:text-[var(--color-error-text)] hover:border-[var(--color-error-border)] disabled:opacity-30 disabled:hover:bg-[var(--surface-card)] disabled:hover:text-[var(--text-secondary)] disabled:hover:border-[var(--border-muted)] disabled:cursor-not-allowed cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </li>
          );
        })}
      </ul>

      {/* Available Sections to Add */}
      <div className="space-y-2 border-t border-[var(--border-muted)]/70 pt-3">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-secondary)]">
            Available to add ({availableItems.length})
          </span>
        </div>
        {availableItems.length === 0 ? (
          <p className="rounded-lg border border-dashed border-[var(--border-muted)] px-3 py-2.5 text-center text-[11px] text-[var(--text-secondary)]">
            All sections are currently pinned to the bottom bar.
          </p>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-1.5">
            {availableItems.map((id) => {
              const meta = SECTION_META[id];
              return (
                <div
                  key={id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-dashed border-[var(--border-muted)] bg-[var(--surface-elevated)]/30 px-2.5 py-1.5 opacity-90 transition-colors hover:opacity-100 hover:border-[var(--input-border)]"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[var(--surface-card)] border border-[var(--border-muted)] text-[var(--text-secondary)]">
                      {meta.icon}
                    </span>
                    <span className="text-xs font-medium text-[var(--text-secondary)] truncate">
                      {meta.label}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleAdd(id)}
                    aria-label={`Add ${meta.label} to bottom navigation bar`}
                    className="inline-flex h-6 shrink-0 items-center gap-0.5 rounded-md border border-[var(--input-border)] bg-[var(--surface-card)] px-2 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] hover:border-[var(--accent-primary)]/50 cursor-pointer transition-colors"
                  >
                    <Plus className="h-3 w-3 text-[var(--accent-primary)]" />
                    Add
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <p className="mt-auto pt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
        Removed shortcuts remain available in the mobile More menu and sidebar.
      </p>
    </div>
  );
});
