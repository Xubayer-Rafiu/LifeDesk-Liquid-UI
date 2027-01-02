import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'motion/react';
import {
  AlarmClock,
  Calendar,
  FileText,
  Plus,
  Search,
  Timer,
  X,
} from 'lucide-react';
import {
  AlarmItem,
  AppRoute,
  AppSettings,
  CalendarEvent,
  ClockTab,
  NoteItem,
  TimerItem,
} from '../../types';
import { formatDate, formatDuration, formatTime } from '../../lib/datetime';
import { BACKDROP_TRANSITION } from '../../lib/motion';
import { SPRING_MODAL, SPRING_MORPH, SPRING_TACTILE, TACTILE_TAP } from '../../motion/springs';

interface GlobalSearchModalProps {
  open: boolean;
  onClose: () => void;
  notes: NoteItem[];
  events: CalendarEvent[];
  alarms: AlarmItem[];
  timers: TimerItem[];
  settings: AppSettings;
  onSelectNote: (noteId: string) => void;
  onSelectEvent: (event: CalendarEvent) => void;
  onNavigateClock: (tab: ClockTab) => void;
  onNavigate: (route: AppRoute) => void;
  onQuickCreateNote: () => void;
  onQuickCreateEvent: () => void;
  onQuickCreateTimer: () => void;
}

interface SearchResult {
  id: string;
  group: string;
  title: string;
  meta: string;
  icon: React.ReactNode;
  action: () => void;
}

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = React.memo(({
  open,
  onClose,
  notes,
  events,
  alarms,
  timers,
  settings,
  onSelectNote,
  onSelectEvent,
  onNavigateClock,
  onNavigate,
  onQuickCreateNote,
  onQuickCreateEvent,
  onQuickCreateTimer,
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      const timer = window.setTimeout(() => inputRef.current?.focus(), 20);
      return () => window.clearTimeout(timer);
    }
  }, [open]);

  const results = useMemo<SearchResult[]>(() => {
    if (!open) return [];
    const q = query.trim().toLowerCase();
    const list: SearchResult[] = [];

    if (!q) {
      list.push(
        {
          id: 'qa-note',
          group: 'Quick Actions',
          title: 'Create new note',
          meta: 'Notepad',
          icon: <Plus className="h-4 w-4 text-[var(--accent-secondary)]" />,
          action: () => {
            onClose();
            onQuickCreateNote();
          },
        },
        {
          id: 'qa-event',
          group: 'Quick Actions',
          title: 'Create calendar event',
          meta: 'Calendar',
          icon: <Calendar className="h-4 w-4 text-[var(--accent-secondary)]" />,
          action: () => {
            onClose();
            onQuickCreateEvent();
          },
        },
        {
          id: 'qa-timer',
          group: 'Quick Actions',
          title: 'New countdown timer',
          meta: 'Clock',
          icon: <Timer className="h-4 w-4 text-[var(--accent-secondary)]" />,
          action: () => {
            onClose();
            onQuickCreateTimer();
          },
        }
      );
      notes.slice(0, 4).forEach((n) => {
        list.push({
          id: `note-${n.id}`,
          group: 'Recent Notes',
          title: n.title || 'Untitled Note',
          meta: n.plainText.slice(0, 60) || 'Empty note',
          icon: <FileText className="h-4 w-4 text-[var(--text-secondary)]" />,
          action: () => {
            onClose();
            onSelectNote(n.id);
          },
        });
      });
      events.slice(0, 4).forEach((ev) => {
        list.push({
          id: `ev-${ev.id}`,
          group: 'Upcoming Events',
          title: ev.title,
          meta: `${formatDate(new Date(ev.start), settings.dateFormat, settings.timezone)}${
            ev.allDay ? ' · All day' : ` · ${formatTime(new Date(ev.start), settings.timeFormat, settings.timezone)}`
          }`,
          icon: <Calendar className="h-4 w-4 text-[var(--text-secondary)]" />,
          action: () => {
            onClose();
            onSelectEvent(ev);
          },
        });
      });
      return list;
    }

    notes.forEach((n) => {
      const hay = `${n.title} ${n.plainText} ${n.tags.join(' ')}`.toLowerCase();
      if (hay.includes(q)) {
        list.push({
          id: `note-${n.id}`,
          group: 'Notes',
          title: n.title || 'Untitled Note',
          meta: n.tags.length ? `${n.tags.join(', ')} · ${formatDate(new Date(n.updatedAt), settings.dateFormat)}` : formatDate(new Date(n.updatedAt), settings.dateFormat),
          icon: <FileText className="h-4 w-4 text-[var(--text-secondary)]" />,
          action: () => {
            onClose();
            onSelectNote(n.id);
          },
        });
      }
    });

    events.forEach((ev) => {
      const hay = `${ev.title} ${ev.description} ${ev.location} ${ev.category}`.toLowerCase();
      if (hay.includes(q)) {
        list.push({
          id: `ev-${ev.id}`,
          group: 'Calendar',
          title: ev.title,
          meta: `${ev.category} · ${formatDate(new Date(ev.start), settings.dateFormat, settings.timezone)}`,
          icon: <Calendar className="h-4 w-4 text-[var(--text-secondary)]" />,
          action: () => {
            onClose();
            onSelectEvent(ev);
          },
        });
      }
    });

    alarms.forEach((a) => {
      if (a.label.toLowerCase().includes(q) || a.time.includes(q)) {
        list.push({
          id: `alarm-${a.id}`,
          group: 'Alarms',
          title: a.label || 'Alarm',
          meta: `${a.time} · ${a.enabled ? 'Enabled' : 'Off'}`,
          icon: <AlarmClock className="h-4 w-4 text-[var(--text-secondary)]" />,
          action: () => {
            onClose();
            onNavigateClock('alarms');
          },
        });
      }
    });

    timers.forEach((t) => {
      if (t.label.toLowerCase().includes(q)) {
        list.push({
          id: `timer-${t.id}`,
          group: 'Timers',
          title: t.label || 'Timer',
          meta: formatDuration(t.durationMs),
          icon: <Timer className="h-4 w-4 text-[var(--text-secondary)]" />,
          action: () => {
            onClose();
            onNavigateClock('timers');
          },
        });
      }
    });

    const pages: { label: string; route: AppRoute }[] = [
      { label: 'Dashboard', route: 'dashboard' },
      { label: 'Calendar', route: 'calendar' },
      { label: 'Notes', route: 'notes' },
      { label: 'Clock & Timers', route: 'clock' },
      { label: 'Money Management', route: 'money' },
      { label: 'Calculator', route: 'calculator' },
      { label: 'Settings', route: 'settings' },
    ];
    pages.forEach((p) => {
      if (p.label.toLowerCase().includes(q)) {
        list.push({
          id: `page-${p.route}`,
          group: 'Navigation',
          title: `Go to ${p.label}`,
          meta: 'Workspace',
          icon: <Search className="h-4 w-4 text-[var(--text-secondary)]" />,
          action: () => {
            onClose();
            onNavigate(p.route);
          },
        });
      }
    });

    return list;
  }, [open, query, notes, events, alarms, timers, settings, onClose, onQuickCreateNote, onQuickCreateEvent, onQuickCreateTimer, onSelectNote, onSelectEvent, onNavigateClock, onNavigate]);

  const prefersReduced = useReducedMotion();
  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (typeof document === 'undefined') return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (results.length ? (prev + 1) % results.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (results.length ? (prev - 1 + results.length) % results.length : 0));
    } else if (e.key === 'Enter' && results[activeIndex]) {
      e.preventDefault();
      results[activeIndex].action();
    }
  };

  const grouped = results.reduce<Record<string, { item: SearchResult; idx: number }[]>>((acc, item, idx) => {
    if (!acc[item.group]) acc[item.group] = [];
    acc[item.group].push({ item, idx });
    return acc;
  }, {});

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="global-search-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={prefersReduced ? { duration: 0 } : BACKDROP_TRANSITION}
          className="ld-modal-backdrop fixed inset-0 z-[80] flex items-start justify-center bg-black/45 px-4 pt-[12vh] backdrop-blur-[4px]"
          role="dialog"
          aria-modal="true"
          aria-label="Global search"
          onClick={onClose}
        >
          <motion.div
            key="global-search-panel"
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.985 }}
            transition={prefersReduced ? { duration: 0 } : SPRING_MODAL}
            className="ld-modal-surface ld-frosted-popover w-full max-w-xl overflow-hidden rounded-2xl border border-[var(--border-muted)] bg-[var(--surface-card)] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={handleKeyDown}
          >
        <div className="flex items-center gap-3 border-b border-[var(--border-muted)] px-4 py-3">
          <Search className="h-4 w-4 text-[var(--text-secondary)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search notes, events, alarms, timers, or actions..."
            className="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none"
          />
          <motion.button
            type="button"
            whileTap={prefersReduced ? undefined : TACTILE_TAP}
            transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
            onClick={onClose}
            className="rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] cursor-pointer"
            aria-label="Close search"
          >
            <X className="h-4 w-4" />
          </motion.button>
        </div>

        <div className="max-h-[55vh] overflow-y-auto p-2">
          {results.length === 0 ? (
            <div className="py-10 text-center text-sm text-[var(--text-secondary)]">
              No matches found for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            <LayoutGroup id="global-search-results">
              {Object.entries(grouped).map(([group, entries]) => (
                <div key={group} className="mb-2 last:mb-0">
                  <div className="px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)]">
                    {group}
                  </div>
                  {entries.map(({ item, idx }) => {
                    const isActive = idx === activeIndex;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={item.action}
                        onMouseEnter={() => setActiveIndex(idx)}
                        className={`relative flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors cursor-pointer ${
                          isActive
                            ? 'text-[var(--text-primary)]'
                            : 'text-[var(--text-strong)]'
                        }`}
                      >
                        {isActive && (
                          <motion.span
                            layoutId="global-search-active-row"
                            transition={prefersReduced ? { duration: 0 } : SPRING_MORPH}
                            aria-hidden="true"
                            className="absolute inset-0 rounded-lg bg-[var(--surface-elevated)] ring-1 ring-[var(--border-muted)]/70"
                          />
                        )}
                        <span className="relative z-10 shrink-0">{item.icon}</span>
                        <div className="relative z-10 min-w-0 flex-1">
                          <div className="truncate text-sm font-medium">{item.title}</div>
                          <div className="truncate text-xs text-[var(--text-secondary)]">
                            {item.meta}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              ))}
            </LayoutGroup>
          )}
        </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
});
