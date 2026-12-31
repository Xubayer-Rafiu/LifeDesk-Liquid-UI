import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUpDown,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Columns2,
  GraduationCap,
  GripVertical,
  LayoutGrid,
  ListTree,
  PanelTop,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Save,
  Timer,
  Trash2,
  Ungroup,
  X,
} from 'lucide-react';
import {
  AppSettings,
  ChapterSortMode,
  STUDY_COLORS,
  StudyChapter,
  StudySession,
  StudySubchapter,
  StudySubject,
  StudyTimerMode,
} from '../../types';
import { generateId } from '../../lib/db';
import { toDateKey } from '../../lib/habits';
import {
  ChapterScheduleState,
  buildSubjectGridWidgets,
  clampImportance,
  formatCompactStudyTime,
  formatStudyDuration,
  getChapterDateSummary,
  getChapterScheduleState,
  getOverallStudySummary,
  getSortedSubchapters,
  getSubchapterStats,
  getSubjectProgress,
  isSubchaptersEnabled,
  mergeSubjectsIntoGroup,
  parseCommaSeparatedNames,
  reorderSubjectGridWidgets,
  reorderSubchaptersList,
  sortChapters,
  ungroupSelectedSubjects,
  ungroupSubjects,
} from '../../lib/study';
import { playSoundOnce, unlockAudio } from '../../lib/audio';
import { RightDrawer } from '../common/RightDrawer';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { ColorPickerField } from '../common/ColorPickerField';
import { StarRating } from './StarRating';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'motion/react';
import {
  BUTTON_TAP,
  EASE_APPLE,
  SPRING_CONTROL,
  SPRING_LAYOUT,
  VIEW_TRANSITION,
} from '../../lib/motion';

const REORDER_TRANSITION = {
  duration: 0.24,
  ease: EASE_APPLE,
} as const;

interface StudyTrackerModuleProps {
  subjects: StudySubject[];
  chapters: StudyChapter[];
  sessions: StudySession[];
  settings: AppSettings;
  onSaveSubject: (subject: StudySubject) => Promise<void>;
  onDeleteSubject: (id: string) => Promise<void>;
  onSaveChapter: (chapter: StudyChapter) => Promise<void>;
  onDeleteChapter: (id: string) => Promise<void>;
  onSaveSession: (session: StudySession) => Promise<void>;
  onDeleteSession: (id: string) => Promise<void>;
}

type StudyViewTab = 'subjects' | 'schedule' | 'sessions';
type ScheduleFilter = 'today' | 'upcoming' | 'overdue' | 'completed' | 'all';

const COUNTDOWN_PRESETS_MIN = [15, 25, 45, 60];

interface LiveTimerState {
  running: boolean;
  mode: StudyTimerMode;
  subjectId: string;
  chapterId: string | null;
  startedAtIso: string | null;
  anchorMs: number | null; // epoch ms when current run segment started
  accumulatedMs: number; // ms accumulated before current segment
  targetDurationMs: number; // used in countdown mode
  completedNotice: boolean;
}

const TIMER_STORAGE_KEY = 'lifedesk_study_timer_v1';
const SUBJECT_LAYOUT_STORAGE_KEY = 'lifedesk_study_subject_layout_v1';

type SubjectLayoutMode = 'grid' | 'tabs';

function loadInitialSubjectLayout(): SubjectLayoutMode {
  try {
    const raw = window.localStorage.getItem(SUBJECT_LAYOUT_STORAGE_KEY);
    if (raw === 'tabs' || raw === 'grid') return raw;
  } catch {
    // Ignore storage read errors
  }
  return 'grid';
}

function loadInitialTimerState(): LiveTimerState {
  try {
    const raw = window.localStorage.getItem(TIMER_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LiveTimerState>;
      if (parsed && (parsed.mode === 'elapsed' || parsed.mode === 'countdown')) {
        return {
          running: Boolean(parsed.running),
          mode: parsed.mode,
          subjectId: typeof parsed.subjectId === 'string' ? parsed.subjectId : '',
          chapterId: typeof parsed.chapterId === 'string' ? parsed.chapterId : null,
          startedAtIso: typeof parsed.startedAtIso === 'string' ? parsed.startedAtIso : null,
          anchorMs: typeof parsed.anchorMs === 'number' ? parsed.anchorMs : null,
          accumulatedMs: typeof parsed.accumulatedMs === 'number' ? parsed.accumulatedMs : 0,
          targetDurationMs:
            typeof parsed.targetDurationMs === 'number' && parsed.targetDurationMs >= 60000
              ? parsed.targetDurationMs
              : 25 * 60 * 1000,
          completedNotice: Boolean(parsed.completedNotice),
        };
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return {
    running: false,
    mode: 'countdown',
    subjectId: '',
    chapterId: null,
    startedAtIso: null,
    anchorMs: null,
    accumulatedMs: 0,
    targetDurationMs: 25 * 60 * 1000,
    completedNotice: false,
  };
}

interface StudyLiveTimerCardProps {
  timer: LiveTimerState;
  setTimer: React.Dispatch<React.SetStateAction<LiveTimerState>>;
  subjects: StudySubject[];
  chaptersForTimerSubject: StudyChapter[];
  settings: AppSettings;
  customMinutes: string;
  setCustomMinutes: React.Dispatch<React.SetStateAction<string>>;
  sessionNote: string;
  setSessionNote: React.Dispatch<React.SetStateAction<string>>;
  onSaveSession: (session: StudySession) => Promise<void>;
  showToast: (msg: string) => void;
  completionHandledRef: React.MutableRefObject<boolean>;
}

const StudyLiveTimerCard: React.FC<StudyLiveTimerCardProps> = ({
  timer,
  setTimer,
  subjects,
  chaptersForTimerSubject,
  settings,
  customMinutes,
  setCustomMinutes,
  sessionNote,
  setSessionNote,
  onSaveSession,
  showToast,
  completionHandledRef,
}) => {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!timer.running) return;
    let id: number | null = null;
    let completionTimeout: number | null = null;

    const clearAll = () => {
      if (id !== null) {
        window.clearInterval(id);
        id = null;
      }
      if (completionTimeout !== null) {
        window.clearTimeout(completionTimeout);
        completionTimeout = null;
      }
    };

    const scheduleCompletionIfHidden = () => {
      if (timer.mode !== 'countdown' || timer.anchorMs === null) return;
      const rem = timer.targetDurationMs - (timer.accumulatedMs + (Date.now() - timer.anchorMs));
      completionTimeout = window.setTimeout(() => setNowMs(Date.now()), Math.max(0, rem));
    };

    const start = () => {
      clearAll();
      setNowMs(Date.now());
      if (document.visibilityState === 'hidden') {
        scheduleCompletionIfHidden();
        return;
      }
      id = window.setInterval(() => setNowMs(Date.now()), 500);
    };

    const onVis = () => start();
    start();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearAll();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [timer.running, timer.mode, timer.anchorMs, timer.accumulatedMs, timer.targetDurationMs]);

  const elapsedMs = useMemo(() => {
    if (timer.running && timer.anchorMs !== null) {
      return Math.max(0, timer.accumulatedMs + (nowMs - timer.anchorMs));
    }
    return Math.max(0, timer.accumulatedMs);
  }, [timer.running, timer.anchorMs, timer.accumulatedMs, nowMs]);

  const displayMs =
    timer.mode === 'countdown' ? Math.max(0, timer.targetDurationMs - elapsedMs) : elapsedMs;

  useEffect(() => {
    if (
      timer.running &&
      timer.mode === 'countdown' &&
      elapsedMs >= timer.targetDurationMs &&
      !completionHandledRef.current
    ) {
      completionHandledRef.current = true;
      const endedIso = new Date().toISOString();
      const targetSubjectId = timer.subjectId || subjects[0]?.id || '';
      if (settings.soundEnabled) {
        playSoundOnce(settings.defaultAlarmSound, settings.customSoundDataUrl, {
          volume: settings.soundVolume,
        });
      }
      setTimer((prev) => ({
        ...prev,
        running: false,
        anchorMs: null,
        accumulatedMs: prev.targetDurationMs,
        completedNotice: true,
      }));
      if (targetSubjectId) {
        const session: StudySession = {
          id: generateId(),
          subjectId: targetSubjectId,
          chapterId: timer.chapterId,
          mode: 'countdown',
          durationMs: timer.targetDurationMs,
          targetDurationMs: timer.targetDurationMs,
          dateKey: toDateKey(new Date()),
          startedAt: timer.startedAtIso || endedIso,
          endedAt: endedIso,
          note: sessionNote.trim(),
          createdAt: endedIso,
          updatedAt: endedIso,
        };
        void onSaveSession(session).then(() => {
          showToast(`Saved ${formatCompactStudyTime(session.durationMs)} study session!`);
          setSessionNote('');
        });
      }
    }
    if (!timer.running && timer.accumulatedMs === 0) {
      completionHandledRef.current = false;
    }
  }, [
    timer.running,
    timer.mode,
    timer.targetDurationMs,
    timer.subjectId,
    timer.chapterId,
    timer.startedAtIso,
    timer.accumulatedMs,
    elapsedMs,
    subjects,
    settings,
    sessionNote,
    onSaveSession,
    setTimer,
    setSessionNote,
    showToast,
    completionHandledRef,
  ]);

  const handleTimerStart = () => {
    if (subjects.length === 0) {
      showToast('Create a subject first to start tracking study time.');
      return;
    }
    unlockAudio();
    const now = Date.now();
    completionHandledRef.current = false;
    setNowMs(now);
    setTimer((prev) => ({
      ...prev,
      running: true,
      subjectId: prev.subjectId || subjects[0].id,
      anchorMs: now,
      startedAtIso: prev.startedAtIso || new Date(now).toISOString(),
      completedNotice: false,
    }));
  };

  const handleTimerPause = () => {
    const now = Date.now();
    setTimer((prev) => {
      const gained = prev.running && prev.anchorMs !== null ? now - prev.anchorMs : 0;
      return {
        ...prev,
        running: false,
        anchorMs: null,
        accumulatedMs: prev.accumulatedMs + gained,
      };
    });
  };

  const handleTimerReset = () => {
    completionHandledRef.current = false;
    setTimer((prev) => ({
      ...prev,
      running: false,
      anchorMs: null,
      startedAtIso: null,
      accumulatedMs: 0,
      completedNotice: false,
    }));
  };

  const handleTimerSaveAndStop = async () => {
    const now = Date.now();
    const currentElapsed =
      timer.running && timer.anchorMs !== null
        ? timer.accumulatedMs + (now - timer.anchorMs)
        : timer.accumulatedMs;
    const durationToSave =
      timer.mode === 'countdown'
        ? Math.min(timer.targetDurationMs, currentElapsed)
        : currentElapsed;
    const targetSubjectId = timer.subjectId || subjects[0]?.id || '';

    if (durationToSave < 5000 || !targetSubjectId) {
      handleTimerReset();
      showToast('Session too short (< 5s) to log.');
      return;
    }
    const endedIso = new Date(now).toISOString();
    const session: StudySession = {
      id: generateId(),
      subjectId: targetSubjectId,
      chapterId: timer.chapterId,
      mode: timer.mode,
      durationMs: Math.round(durationToSave),
      targetDurationMs: timer.mode === 'countdown' ? timer.targetDurationMs : 0,
      dateKey: toDateKey(new Date(now)),
      startedAt: timer.startedAtIso || endedIso,
      endedAt: endedIso,
      note: sessionNote.trim(),
      createdAt: endedIso,
      updatedAt: endedIso,
    };
    handleTimerReset();
    setSessionNote('');
    await onSaveSession(session);
    showToast(`Logged ${formatCompactStudyTime(session.durationMs)} study session`);
  };

  const handleSetTimerMode = (mode: StudyTimerMode) => {
    if (timer.running || timer.accumulatedMs > 0) return;
    setTimer((prev) => ({ ...prev, mode, completedNotice: false }));
  };

  const handleSetCountdownMinutes = (mins: number) => {
    if (timer.running || timer.accumulatedMs > 0) return;
    const clamped = Math.max(1, Math.min(360, Math.round(mins)));
    setCustomMinutes(String(clamped));
    setTimer((prev) => ({
      ...prev,
      mode: 'countdown',
      targetDurationMs: clamped * 60 * 1000,
      completedNotice: false,
    }));
  };

  const timerProgressPercent =
    timer.mode === 'countdown' && timer.targetDurationMs > 0
      ? Math.min(100, (elapsedMs / timer.targetDurationMs) * 100)
      : 0;

  return (
    <section className="rounded-2xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl border border-[var(--border-muted)] bg-[var(--surface-elevated)] p-1">
            <button
              type="button"
              disabled={timer.running || timer.accumulatedMs > 0}
              onClick={() => handleSetTimerMode('countdown')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed ${
                timer.mode === 'countdown'
                  ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Timer className="h-3.5 w-3.5" />
              Countdown
            </button>
            <button
              type="button"
              disabled={timer.running || timer.accumulatedMs > 0}
              onClick={() => handleSetTimerMode('elapsed')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed ${
                timer.mode === 'elapsed'
                  ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
              Elapsed
            </button>
          </div>
          {timer.completedNotice && (
            <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--color-success-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--color-success-text)]">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Session saved
            </span>
          )}
        </div>

        {timer.mode === 'countdown' && !timer.running && timer.accumulatedMs === 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {COUNTDOWN_PRESETS_MIN.map((m) => {
              const active = timer.targetDurationMs === m * 60 * 1000;
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => handleSetCountdownMinutes(m)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--color-success)] text-[var(--color-success-fg)]'
                      : 'border border-[var(--border-muted)] bg-[var(--surface-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {m}m
                </button>
              );
            })}
            <div className="inline-flex items-center gap-1 ml-1">
              <input
                type="number"
                inputMode="numeric"
                step={1}
                min={1}
                max={360}
                value={customMinutes}
                onChange={(e) => setCustomMinutes(e.target.value)}
                onBlur={() => {
                  const n = Math.round(Number(customMinutes));
                  if (Number.isFinite(n)) {
                    const clamped = Math.max(1, Math.min(360, n));
                    setCustomMinutes(String(clamped));
                    handleSetCountdownMinutes(clamped);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    const n = Math.round(Number(customMinutes));
                    if (Number.isFinite(n)) {
                      const clamped = Math.max(1, Math.min(360, n));
                      setCustomMinutes(String(clamped));
                      handleSetCountdownMinutes(clamped);
                    }
                  }
                }}
                aria-label="Custom countdown minutes"
                className="h-7 w-14 rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2 text-center text-xs font-semibold tabular-nums text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
              <span className="text-[11px] text-[var(--text-secondary)]">min</span>
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4 min-w-0 flex-1">
          <div className="tabular-nums text-4xl sm:text-5xl font-bold tracking-tight text-[var(--text-primary)] leading-none shrink-0">
            {formatStudyDuration(displayMs)}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 flex-1 min-w-0">
            <select
              value={timer.subjectId}
              onChange={(e) =>
                setTimer((prev) => ({ ...prev, subjectId: e.target.value, chapterId: null }))
              }
              aria-label="Study timer subject"
              className="h-9 rounded-xl border border-[var(--input-border)] bg-[var(--app-background)] px-3 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
            >
              {subjects.length === 0 ? (
                <option value="">No subjects yet</option>
              ) : (
                subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))
              )}
            </select>

            <select
              value={timer.chapterId || ''}
              onChange={(e) =>
                setTimer((prev) => ({ ...prev, chapterId: e.target.value || null }))
              }
              aria-label="Study timer chapter"
              className="h-9 rounded-xl border border-[var(--input-border)] bg-[var(--app-background)] px-3 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
            >
              <option value="">All / general study</option>
              {chaptersForTimerSubject.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.completed ? '✓ ' : ''}
                  {c.title}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {timer.running ? (
            <button
              type="button"
              onClick={handleTimerPause}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-[var(--color-warning)] px-4 text-xs font-semibold text-[var(--color-warning-fg)] hover:opacity-90 transition-opacity cursor-pointer"
            >
              <Pause className="h-4 w-4" />
              Pause
            </button>
          ) : (
            <button
              type="button"
              onClick={handleTimerStart}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-[var(--accent-primary)] px-5 text-xs font-semibold text-[var(--accent-primary-fg)] hover:opacity-90 transition-opacity cursor-pointer"
            >
              <Play className="h-4 w-4" />
              {elapsedMs > 0 ? 'Resume' : 'Start Focus'}
            </button>
          )}

          {(elapsedMs > 0 || timer.running) && (
            <>
              <button
                type="button"
                onClick={() => void handleTimerSaveAndStop()}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[var(--color-success)] px-4 text-xs font-semibold text-[var(--color-success-fg)] hover:opacity-90 transition-opacity cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                Finish & Log
              </button>
              <button
                type="button"
                onClick={handleTimerReset}
                className="inline-flex h-10 items-center justify-center rounded-xl border border-[var(--input-border)] bg-[var(--surface-elevated)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)] cursor-pointer"
                title="Reset timer without saving"
                aria-label="Reset timer"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            </>
          )}
        </div>
      </div>

      {(timer.running || elapsedMs > 0) && (
        <div className="space-y-2 pt-1">
          {timer.mode === 'countdown' && (
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-elevated)]">
              <div
                className="h-full rounded-full bg-[var(--accent-primary)] transition-all duration-200"
                style={{ width: `${timerProgressPercent}%` }}
              />
            </div>
          )}
          <input
            type="text"
            value={sessionNote}
            onChange={(e) => setSessionNote(e.target.value)}
            placeholder="Optional note for this study session (e.g., solved practice problems 1–12)..."
            className="h-8 w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 focus:border-[var(--accent-primary)] focus:outline-none"
          />
        </div>
      )}
    </section>
  );
};

export const StudyTrackerModule: React.FC<StudyTrackerModuleProps> = React.memo(({
  subjects,
  chapters,
  sessions,
  settings,
  onSaveSubject,
  onDeleteSubject,
  onSaveChapter,
  onDeleteChapter,
  onSaveSession,
  onDeleteSession,
}) => {
  const prefersReduced = useReducedMotion();
  const todayKey = useMemo(() => toDateKey(new Date()), []);

  const [activeTab, setActiveTab] = useState<StudyViewTab>('subjects');
  const [subjectLayout, setSubjectLayout] = useState<SubjectLayoutMode>(() =>
    loadInitialSubjectLayout()
  );
  const [selectedSubjectTabId, setSelectedSubjectTabId] = useState<string | null>(null);
  const [draggingSubjectId, setDraggingSubjectId] = useState<string | null>(null);
  const [dragOverSubjectId, setDragOverSubjectId] = useState<string | null>(null);
  const [pointerDragPos, setPointerDragPos] = useState<{ x: number; y: number } | null>(null);
  const [selectedSubjectIds, setSelectedSubjectIds] = useState<Set<string>>(() => new Set());
  const draggingSubjectRef = useRef<string | null>(null);
  const dragOverSubjectRef = useRef<string | null>(null);
  const pointerCleanupRef = useRef<(() => void) | null>(null);
  const [draggingChapterId, setDraggingChapterId] = useState<string | null>(null);
  const [dragOverChapterId, setDragOverChapterId] = useState<string | null>(null);
  const draggingChapterRef = useRef<{ subjectId: string; chapterId: string } | null>(null);
  const dragOverChapterRef = useRef<string | null>(null);
  const chapterPointerCleanupRef = useRef<(() => void) | null>(null);
  const [scheduleFilter, setScheduleFilter] = useState<ScheduleFilter>('today');
  const [expandedSubjects, setExpandedSubjects] = useState<Record<string, boolean>>({});
  const [expandedSubchapters, setExpandedSubchapters] = useState<Record<string, boolean>>({});
  const [subchapterDrafts, setSubchapterDrafts] = useState<Record<string, string>>({});
  const [editingSubchapter, setEditingSubchapter] = useState<{
    chapterId: string;
    subchapterId: string;
    title: string;
  } | null>(null);
  const [draggingSubchapterId, setDraggingSubchapterId] = useState<string | null>(null);
  const [dragOverSubchapterId, setDragOverSubchapterId] = useState<string | null>(null);
  const draggingSubchapterRef = useRef<{ chapterId: string; subchapterId: string } | null>(null);
  const dragOverSubchapterRef = useRef<string | null>(null);
  const subchapterPointerCleanupRef = useRef<(() => void) | null>(null);
  const [newSubjectName, setNewSubjectName] = useState('');
  const [chapterDrafts, setChapterDrafts] = useState<Record<string, string>>({});
  const [chapterDueDrafts, setChapterDueDrafts] = useState<Record<string, string>>({});
  const [customMinutes, setCustomMinutes] = useState('25');
  const [sessionNote, setSessionNote] = useState('');

  // Live timer state (wall-clock anchored & persisted in localStorage)
  const [timer, setTimer] = useState<LiveTimerState>(() => loadInitialTimerState());
  const completionHandledRef = useRef(false);

  // Subject drawer editor
  const [subjectDrawerOpen, setSubjectDrawerOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState<StudySubject | null>(null);
  const [subjectForm, setSubjectForm] = useState({
    name: '',
    code: '',
    description: '',
    color: STUDY_COLORS[0],
    targetDate: '',
    targetHours: '',
    importance: 0,
  });

  // Chapter drawer editor
  const [chapterDrawerOpen, setChapterDrawerOpen] = useState(false);
  const [editingChapter, setEditingChapter] = useState<StudyChapter | null>(null);
  const [chapterForm, setChapterForm] = useState({
    title: '',
    subjectId: '',
    notes: '',
    startDate: '',
    dueDate: '',
    scheduledDates: [] as string[],
    extraDateInput: '',
    estimatedMinutes: '',
    importance: 0,
    completed: false,
  });

  // Delete confirmation
  const [confirmDelete, setConfirmDelete] = useState<{
    kind: 'subject' | 'subjects-bulk' | 'chapter' | 'subchapter' | 'session';
    id: string;
    ids?: string[];
    label: string;
    parentChapterId?: string;
    extraCount?: number;
  } | null>(null);

  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setToast(null);
    }, 2500);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Persist timer state so navigation or refresh keeps running timer accurate
  useEffect(() => {
    try {
      window.localStorage.setItem(TIMER_STORAGE_KEY, JSON.stringify(timer));
    } catch {
      // Non-fatal
    }
  }, [timer]);

  // Ensure timer subject stays valid if subjects exist
  useEffect(() => {
    if (!timer.subjectId && subjects.length > 0) {
      setTimer((prev) => ({ ...prev, subjectId: subjects[0].id }));
    } else if (timer.subjectId && subjects.length > 0 && !subjects.some((s) => s.id === timer.subjectId)) {
      setTimer((prev) => ({ ...prev, subjectId: subjects[0].id, chapterId: null }));
    }
  }, [subjects, timer.subjectId]);

  // Persist selected subject layout (Grid vs Tabs) locally
  useEffect(() => {
    try {
      window.localStorage.setItem(SUBJECT_LAYOUT_STORAGE_KEY, subjectLayout);
    } catch {
      // Non-fatal
    }
  }, [subjectLayout]);

  const orderedSubjects = useMemo(
    () =>
      [...subjects].sort(
        (a, b) => (a.order ?? 0) - (b.order ?? 0) || a.createdAt.localeCompare(b.createdAt)
      ),
    [subjects]
  );

  // Keep selected subject tab valid
  useEffect(() => {
    if (orderedSubjects.length === 0) {
      if (selectedSubjectTabId !== null) setSelectedSubjectTabId(null);
      return;
    }
    if (!selectedSubjectTabId || !orderedSubjects.some((s) => s.id === selectedSubjectTabId)) {
      setSelectedSubjectTabId(orderedSubjects[0].id);
    }
  }, [orderedSubjects, selectedSubjectTabId]);

  const clearSubjectDrag = () => {
    if (pointerCleanupRef.current) {
      pointerCleanupRef.current();
      pointerCleanupRef.current = null;
    }
    draggingSubjectRef.current = null;
    dragOverSubjectRef.current = null;
    setDraggingSubjectId(null);
    setDragOverSubjectId(null);
    setPointerDragPos(null);
  };

  useEffect(() => {
    return () => {
      if (pointerCleanupRef.current) {
        pointerCleanupRef.current();
        pointerCleanupRef.current = null;
      }
      if (chapterPointerCleanupRef.current) {
        chapterPointerCleanupRef.current();
        chapterPointerCleanupRef.current = null;
      }
      if (subchapterPointerCleanupRef.current) {
        subchapterPointerCleanupRef.current();
        subchapterPointerCleanupRef.current = null;
      }
    };
  }, []);

  const gridWidgets = useMemo(
    () => buildSubjectGridWidgets(orderedSubjects),
    [orderedSubjects]
  );

  const groupedSubjectIds = useMemo(() => {
    const ids = new Set<string>();
    for (const widget of gridWidgets) {
      if (widget.kind === 'group') {
        for (const member of widget.subjects) {
          ids.add(member.id);
        }
      }
    }
    return ids;
  }, [gridWidgets]);

  // Prune stale IDs if subjects are removed while keeping selections across Grid/Tabs
  useEffect(() => {
    setSelectedSubjectIds((prev) => {
      if (prev.size === 0) return prev;
      const validIds = new Set(orderedSubjects.map((s) => s.id));
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (validIds.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [orderedSubjects]);

  const toggleSubjectSelection = (subjectId: string) => {
    setSelectedSubjectIds((prev) => {
      const next = new Set(prev);
      if (next.has(subjectId)) next.delete(subjectId);
      else next.add(subjectId);
      return next;
    });
  };

  const selectedSubjectsList = useMemo(
    () => orderedSubjects.filter((s) => selectedSubjectIds.has(s.id)),
    [orderedSubjects, selectedSubjectIds]
  );

  const selectedGroupedCount = useMemo(
    () => selectedSubjectsList.filter((s) => groupedSubjectIds.has(s.id)).length,
    [selectedSubjectsList, groupedSubjectIds]
  );

  const handleMergeSelectedSubjects = async () => {
    if (selectedSubjectIds.size < 2) return;
    const nowIso = new Date().toISOString();
    const newGroupId = generateId();
    const changed = mergeSubjectsIntoGroup(orderedSubjects, selectedSubjectIds, newGroupId, nowIso);
    if (changed.length === 0) return;
    const mergedCount = selectedSubjectIds.size;
    setSelectedSubjectIds(new Set());
    for (const record of changed) {
      await onSaveSubject(record);
    }
    showToast(`Grouped ${mergedCount} subjects side by side`);
  };

  const handleUngroupSelectedSubjects = async () => {
    if (selectedGroupedCount === 0) return;
    const nowIso = new Date().toISOString();
    const changed = ungroupSelectedSubjects(orderedSubjects, selectedSubjectIds, nowIso);
    setSelectedSubjectIds(new Set());
    if (changed.length === 0) return;
    for (const record of changed) {
      await onSaveSubject(record);
    }
    showToast(`Ungrouped selected subject${selectedGroupedCount > 1 ? 's' : ''}`);
  };

  const handleRequestDeleteSelectedSubjects = () => {
    if (selectedSubjectsList.length === 0) return;
    const ids = selectedSubjectsList.map((s) => s.id);
    const totalChaptersAffected = ids.reduce(
      (sum, id) => sum + (chaptersBySubject.get(id)?.length || 0),
      0
    );
    const previewNames = selectedSubjectsList
      .slice(0, 3)
      .map((s) => s.name)
      .join(', ');
    const label =
      selectedSubjectsList.length === 1
        ? selectedSubjectsList[0].name
        : `${selectedSubjectsList.length} subjects (${previewNames}${
            selectedSubjectsList.length > 3 ? '…' : ''
          })`;
    setConfirmDelete({
      kind: 'subjects-bulk',
      id: ids[0],
      ids,
      label,
      extraCount: totalChaptersAffected,
    });
  };

  const handleUngroupSubjects = async (groupId: string) => {
    const nowIso = new Date().toISOString();
    const changed = ungroupSubjects(orderedSubjects, groupId, nowIso);
    if (changed.length === 0) return;
    for (const record of changed) {
      await onSaveSubject(record);
    }
    showToast(`Ungrouped ${changed.length} subjects`);
  };

  const reorderSubjects = (sourceKey: string, targetKey: string) => {
    if (!sourceKey || !targetKey || sourceKey === targetKey) return;
    const nowIso = new Date().toISOString();
    const changed = reorderSubjectGridWidgets(orderedSubjects, sourceKey, targetKey, nowIso);
    for (const record of changed) {
      void onSaveSubject(record);
    }
  };

  const reorderSubjectsRef = useRef(reorderSubjects);
  reorderSubjectsRef.current = reorderSubjects;

  const startSubjectPointerDrag = (e: React.PointerEvent<HTMLElement>, widgetKey: string) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    e.stopPropagation();

    clearSubjectDrag();
    draggingSubjectRef.current = widgetKey;
    setDraggingSubjectId(widgetKey);
    setPointerDragPos({ x: e.clientX, y: e.clientY });

    const prevUserSelect = document.body.style.userSelect;
    document.body.style.userSelect = 'none';

    const onPointerMove = (ev: PointerEvent) => {
      setPointerDragPos({ x: ev.clientX, y: ev.clientY });
      const stack = document.elementsFromPoint(ev.clientX, ev.clientY);
      let foundTarget: string | null = null;
      for (const el of stack) {
        const widgetEl = (el as HTMLElement).closest?.('[data-study-widget-key]') as HTMLElement | null;
        if (widgetEl) {
          const key = widgetEl.getAttribute('data-study-widget-key');
          if (key && key !== widgetKey) {
            foundTarget = key;
          }
          break;
        }
      }
      if (dragOverSubjectRef.current !== foundTarget) {
        dragOverSubjectRef.current = foundTarget;
        setDragOverSubjectId(foundTarget);
      }
    };

    const finishDrag = () => {
      const sourceKey = draggingSubjectRef.current;
      const targetKey = dragOverSubjectRef.current;
      clearSubjectDrag();
      if (sourceKey && targetKey && sourceKey !== targetKey) {
        reorderSubjectsRef.current(sourceKey, targetKey);
      }
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('pointercancel', clearSubjectDrag);
      document.body.style.userSelect = prevUserSelect;
    };

    pointerCleanupRef.current = cleanup;
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerup', finishDrag, { once: true });
    window.addEventListener('pointercancel', clearSubjectDrag, { once: true });
  };

  const moveSubjectByOffset = (widgetKey: string, delta: -1 | 1) => {
    const idx = gridWidgets.findIndex((w) => w.key === widgetKey);
    const nextIdx = idx + delta;
    if (idx === -1 || nextIdx < 0 || nextIdx >= gridWidgets.length) return;
    reorderSubjects(widgetKey, gridWidgets[nextIdx].key);
  };

  // Keep subjects expanded by default when created
  useEffect(() => {
    setExpandedSubjects((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const s of subjects) {
        if (next[s.id] === undefined) {
          next[s.id] = true;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [subjects]);

  const summary = useMemo(
    () => getOverallStudySummary(subjects, chapters, sessions, todayKey),
    [subjects, chapters, sessions, todayKey]
  );

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const chapterMap = useMemo(() => new Map(chapters.map((c) => [c.id, c])), [chapters]);

  const rawChaptersBySubject = useMemo(() => {
    const grouped = new Map<string, StudyChapter[]>();
    for (const ch of chapters) {
      const arr = grouped.get(ch.subjectId);
      if (arr) arr.push(ch);
      else grouped.set(ch.subjectId, [ch]);
    }
    for (const arr of grouped.values()) {
      arr.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.createdAt.localeCompare(b.createdAt));
    }
    return grouped;
  }, [chapters]);

  const chaptersBySubject = useMemo(() => {
    const sorted = new Map<string, StudyChapter[]>();
    for (const [subjId, arr] of rawChaptersBySubject.entries()) {
      const mode: ChapterSortMode = subjectMap.get(subjId)?.chapterSort || 'custom';
      sorted.set(subjId, sortChapters(arr, mode));
    }
    return sorted;
  }, [rawChaptersBySubject, subjectMap]);

  const clearChapterDrag = () => {
    if (chapterPointerCleanupRef.current) {
      chapterPointerCleanupRef.current();
      chapterPointerCleanupRef.current = null;
    }
    draggingChapterRef.current = null;
    dragOverChapterRef.current = null;
    setDraggingChapterId(null);
    setDragOverChapterId(null);
    setPointerDragPos(null);
  };

  const reorderChapters = (subjectId: string, sourceId: string, targetId: string) => {
    if (!sourceId || !targetId || sourceId === targetId) return;
    const subj = subjectMap.get(subjectId);
    const currentView = chaptersBySubject.get(subjectId) || [];
    const list = [...currentView];
    const sourceIdx = list.findIndex((c) => c.id === sourceId);
    const targetIdx = list.findIndex((c) => c.id === targetId);
    if (sourceIdx === -1 || targetIdx === -1) return;
    const [moved] = list.splice(sourceIdx, 1);
    list.splice(targetIdx, 0, moved);
    const nowIso = new Date().toISOString();
    list.forEach((ch, idx) => {
      if (ch.order !== idx) {
        void onSaveChapter({ ...ch, order: idx, updatedAt: nowIso });
      }
    });
    if (subj && (subj.chapterSort || 'custom') !== 'custom') {
      void onSaveSubject({ ...subj, chapterSort: 'custom', updatedAt: nowIso });
    }
  };

  const reorderChaptersRef = useRef(reorderChapters);
  reorderChaptersRef.current = reorderChapters;

  const startChapterPointerDrag = (
    e: React.PointerEvent<HTMLElement>,
    subjectId: string,
    chapterId: string
  ) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    e.stopPropagation();

    clearChapterDrag();
    draggingChapterRef.current = { subjectId, chapterId };
    setDraggingChapterId(chapterId);
    setPointerDragPos({ x: e.clientX, y: e.clientY });

    const prevUserSelect = document.body.style.userSelect;
    document.body.style.userSelect = 'none';

    const onPointerMove = (ev: PointerEvent) => {
      setPointerDragPos({ x: ev.clientX, y: ev.clientY });
      const stack = document.elementsFromPoint(ev.clientX, ev.clientY);
      let foundTarget: string | null = null;
      for (const el of stack) {
        const row = (el as HTMLElement).closest?.('[data-study-chapter-row]') as HTMLElement | null;
        if (row) {
          const rowSubjectId = row.getAttribute('data-study-chapter-subject');
          const rowChapterId = row.getAttribute('data-study-chapter-row');
          if (rowSubjectId === subjectId && rowChapterId && rowChapterId !== chapterId) {
            foundTarget = rowChapterId;
          }
          break;
        }
      }
      if (dragOverChapterRef.current !== foundTarget) {
        dragOverChapterRef.current = foundTarget;
        setDragOverChapterId(foundTarget);
      }
    };

    const finishDrag = () => {
      const src = draggingChapterRef.current;
      const targetId = dragOverChapterRef.current;
      clearChapterDrag();
      if (src && targetId && src.chapterId !== targetId) {
        reorderChaptersRef.current(src.subjectId, src.chapterId, targetId);
      }
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('pointercancel', clearChapterDrag);
      document.body.style.userSelect = prevUserSelect;
    };

    chapterPointerCleanupRef.current = cleanup;
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerup', finishDrag, { once: true });
    window.addEventListener('pointercancel', clearChapterDrag, { once: true });
  };

  const moveChapterByOffset = (subjectId: string, chapterId: string, delta: -1 | 1) => {
    const list = chaptersBySubject.get(subjectId) || [];
    const idx = list.findIndex((c) => c.id === chapterId);
    const nextIdx = idx + delta;
    if (idx === -1 || nextIdx < 0 || nextIdx >= list.length) return;
    reorderChapters(subjectId, chapterId, list[nextIdx].id);
  };

  const progressBySubject = useMemo(() => {
    const map = new Map<string, ReturnType<typeof getSubjectProgress>>();
    for (const s of subjects) {
      map.set(s.id, getSubjectProgress(s.id, chapters, sessions, todayKey));
    }
    return map;
  }, [subjects, chapters, sessions, todayKey]);

  const chaptersForTimerSubject = useMemo(
    () => chaptersBySubject.get(timer.subjectId) || [],
    [chaptersBySubject, timer.subjectId]
  );

  const filteredScheduleChapters = useMemo(() => {
    return chapters
      .map((ch) => ({
        chapter: ch,
        subject: subjectMap.get(ch.subjectId) || null,
        state: getChapterScheduleState(ch, todayKey),
      }))
      .filter(({ state }) => {
        if (scheduleFilter === 'all') return true;
        return state === scheduleFilter;
      })
      .sort((a, b) => {
        const orderRank: Record<ChapterScheduleState, number> = {
          overdue: 0,
          today: 1,
          upcoming: 2,
          unscheduled: 3,
          completed: 4,
        };
        const rDiff = orderRank[a.state] - orderRank[b.state];
        if (rDiff !== 0) return rDiff;
        const aDate = a.chapter.dueDate || a.chapter.startDate || '9999-12-31';
        const bDate = b.chapter.dueDate || b.chapter.startDate || '9999-12-31';
        return aDate.localeCompare(bDate) || a.chapter.order - b.chapter.order;
      });
  }, [chapters, subjectMap, todayKey, scheduleFilter]);

  const subjectTimeBreakdown = useMemo(() => {
    const totals = new Map<string, number>();
    for (const s of sessions) {
      totals.set(s.subjectId, (totals.get(s.subjectId) || 0) + (s.durationMs || 0));
    }
    return subjects
      .map((subj) => ({
        subject: subj,
        totalMs: totals.get(subj.id) || 0,
      }))
      .sort((a, b) => b.totalMs - a.totalMs);
  }, [subjects, sessions]);

  // --- Handlers: Subjects ---
  const handleQuickAddSubject = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const { names, skippedDuplicates } = parseCommaSeparatedNames(
      newSubjectName,
      subjects.map((s) => s.name)
    );
    if (names.length === 0) {
      if (skippedDuplicates > 0) {
        showToast(
          skippedDuplicates === 1
            ? 'Subject already exists'
            : `${skippedDuplicates} duplicate subjects skipped`
        );
      }
      return;
    }

    const nowIso = new Date().toISOString();
    const baseOrder = subjects.length;
    const created: StudySubject[] = names.map((name, idx) => ({
      id: generateId(),
      name,
      code: '',
      description: '',
      color: STUDY_COLORS[(baseOrder + idx) % STUDY_COLORS.length],
      targetDate: '',
      targetHours: 0,
      order: baseOrder + idx,
      importance: 0,
      chapterSort: 'custom',
      createdAt: nowIso,
      updatedAt: nowIso,
    }));

    setNewSubjectName('');
    setExpandedSubjects((prev) => {
      const next = { ...prev };
      for (const s of created) next[s.id] = true;
      return next;
    });
    for (const s of created) {
      await onSaveSubject(s);
    }
    if (!timer.subjectId && created[0]) {
      setTimer((prev) => ({ ...prev, subjectId: created[0].id }));
    }
    const skipNote = skippedDuplicates > 0 ? ` (${skippedDuplicates} duplicate${skippedDuplicates === 1 ? '' : 's'} skipped)` : '';
    showToast(
      created.length === 1
        ? `Added subject "${created[0].name}"${skipNote}`
        : `Added ${created.length} subjects${skipNote}`
    );
  };

  const handleRateSubject = async (subj: StudySubject, nextImportance: number) => {
    await onSaveSubject({
      ...subj,
      importance: clampImportance(nextImportance),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleChangeChapterSort = async (subj: StudySubject, chapterSort: ChapterSortMode) => {
    if ((subj.chapterSort || 'custom') === chapterSort) return;
    await onSaveSubject({
      ...subj,
      chapterSort,
      updatedAt: new Date().toISOString(),
    });
  };

  const openNewSubjectDrawer = () => {
    setEditingSubject(null);
    setSubjectForm({
      name: '',
      code: '',
      description: '',
      color: STUDY_COLORS[subjects.length % STUDY_COLORS.length],
      targetDate: '',
      targetHours: '',
      importance: 0,
    });
    setSubjectDrawerOpen(true);
  };

  const openEditSubjectDrawer = (subj: StudySubject) => {
    setEditingSubject(subj);
    setSubjectForm({
      name: subj.name,
      code: subj.code || '',
      description: subj.description || '',
      color: subj.color || STUDY_COLORS[0],
      targetDate: subj.targetDate || '',
      targetHours: subj.targetHours > 0 ? String(subj.targetHours) : '',
      importance: clampImportance(subj.importance),
    });
    setSubjectDrawerOpen(true);
  };

  const handleSaveSubjectForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const nowIso = new Date().toISOString();
    const parsedHours = Math.max(0, Number(subjectForm.targetHours) || 0);
    const importance = clampImportance(subjectForm.importance);

    if (editingSubject) {
      const name = subjectForm.name.trim();
      if (!name) return;
      const record: StudySubject = {
        ...editingSubject,
        name,
        code: subjectForm.code.trim(),
        description: subjectForm.description.trim(),
        color: subjectForm.color,
        targetDate: subjectForm.targetDate,
        targetHours: parsedHours,
        importance,
        updatedAt: nowIso,
      };
      await onSaveSubject(record);
      setSubjectDrawerOpen(false);
      setExpandedSubjects((prev) => ({ ...prev, [record.id]: true }));
      showToast('Subject updated');
      return;
    }

    const { names, skippedDuplicates } = parseCommaSeparatedNames(
      subjectForm.name,
      subjects.map((s) => s.name)
    );
    if (names.length === 0) {
      if (skippedDuplicates > 0) {
        showToast(
          skippedDuplicates === 1
            ? 'Subject already exists'
            : `${skippedDuplicates} duplicate subjects skipped`
        );
      }
      return;
    }

    const baseOrder = subjects.length;
    const created: StudySubject[] = names.map((name, idx) => ({
      id: generateId(),
      name,
      code: names.length === 1 ? subjectForm.code.trim() : '',
      description: subjectForm.description.trim(),
      color:
        names.length === 1
          ? subjectForm.color
          : STUDY_COLORS[(STUDY_COLORS.indexOf(subjectForm.color) + idx + STUDY_COLORS.length) % STUDY_COLORS.length],
      targetDate: subjectForm.targetDate,
      targetHours: parsedHours,
      order: baseOrder + idx,
      importance,
      chapterSort: 'custom',
      createdAt: nowIso,
      updatedAt: nowIso,
    }));

    for (const record of created) {
      await onSaveSubject(record);
    }
    setSubjectDrawerOpen(false);
    setExpandedSubjects((prev) => {
      const next = { ...prev };
      for (const r of created) next[r.id] = true;
      return next;
    });
    if (!timer.subjectId && created[0]) {
      setTimer((prev) => ({ ...prev, subjectId: created[0].id }));
    }
    const skipNote = skippedDuplicates > 0 ? ` (${skippedDuplicates} duplicate${skippedDuplicates === 1 ? '' : 's'} skipped)` : '';
    showToast(
      created.length === 1
        ? `Added subject "${created[0].name}"${skipNote}`
        : `Added ${created.length} subjects${skipNote}`
    );
  };

  // --- Handlers: Chapters ---
  const handleQuickAddChapter = async (subjectId: string) => {
    const existingForSubject = chapters.filter((c) => c.subjectId === subjectId);
    const { names, skippedDuplicates } = parseCommaSeparatedNames(
      chapterDrafts[subjectId] || '',
      existingForSubject.map((c) => c.title)
    );
    if (names.length === 0) {
      if (skippedDuplicates > 0) {
        showToast(
          skippedDuplicates === 1
            ? 'Chapter already exists in this subject'
            : `${skippedDuplicates} duplicate chapters skipped`
        );
      }
      return;
    }

    const dueDate = chapterDueDrafts[subjectId] || '';
    const maxOrder = existingForSubject.reduce((max, c) => Math.max(max, c.order ?? -1), -1);
    const nowIso = new Date().toISOString();
    setChapterDrafts((prev) => ({ ...prev, [subjectId]: '' }));
    for (let i = 0; i < names.length; i++) {
      const ch: StudyChapter = {
        id: generateId(),
        subjectId,
        title: names[i],
        notes: '',
        completed: false,
        completedAt: null,
        order: maxOrder + 1 + i,
        importance: 0,
        startDate: '',
        dueDate,
        scheduledDates: [],
        estimatedMinutes: 0,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await onSaveChapter(ch);
    }
    const skipNote = skippedDuplicates > 0 ? ` (${skippedDuplicates} duplicate${skippedDuplicates === 1 ? '' : 's'} skipped)` : '';
    if (names.length > 1 || skippedDuplicates > 0) {
      showToast(
        names.length === 1
          ? `Added chapter "${names[0]}"${skipNote}`
          : `Added ${names.length} chapters${skipNote}`
      );
    }
  };

  const handleRateChapter = async (ch: StudyChapter, nextImportance: number) => {
    await onSaveChapter({
      ...ch,
      importance: clampImportance(nextImportance),
      updatedAt: new Date().toISOString(),
    });
  };

  const toggleChapterCompleted = async (ch: StudyChapter) => {
    const nowIso = new Date().toISOString();
    const nextCompleted = !ch.completed;
    await onSaveChapter({
      ...ch,
      completed: nextCompleted,
      completedAt: nextCompleted ? nowIso : null,
      updatedAt: nowIso,
    });
  };

  // --- Handlers: Subchapters (strictly scoped to parent chapter) ---
  const clearSubchapterDrag = () => {
    if (subchapterPointerCleanupRef.current) {
      subchapterPointerCleanupRef.current();
      subchapterPointerCleanupRef.current = null;
    }
    draggingSubchapterRef.current = null;
    dragOverSubchapterRef.current = null;
    setDraggingSubchapterId(null);
    setDragOverSubchapterId(null);
    setPointerDragPos(null);
  };

  const handleToggleSubchaptersEnabled = async (ch: StudyChapter) => {
    const nextEnabled = !isSubchaptersEnabled(ch);
    const nowIso = new Date().toISOString();
    if (nextEnabled) {
      setExpandedSubchapters((prev) => ({ ...prev, [ch.id]: true }));
    } else {
      setExpandedSubchapters((prev) => ({ ...prev, [ch.id]: false }));
      if (editingSubchapter?.chapterId === ch.id) {
        setEditingSubchapter(null);
      }
    }
    await onSaveChapter({
      ...ch,
      subchaptersEnabled: nextEnabled,
      updatedAt: nowIso,
    });
    showToast(nextEnabled ? 'Subchapters enabled' : 'Subchapters hidden');
  };

  const handleAddSubchapters = async (ch: StudyChapter) => {
    const existing = getSortedSubchapters(ch);
    const { names, skippedDuplicates } = parseCommaSeparatedNames(
      subchapterDrafts[ch.id] || '',
      existing.map((sc) => sc.title)
    );
    if (names.length === 0) {
      if (skippedDuplicates > 0) {
        showToast(
          skippedDuplicates === 1
            ? 'Subchapter already exists in this chapter'
            : `${skippedDuplicates} duplicate subchapters skipped`
        );
      }
      return;
    }

    const maxOrder = existing.reduce((max, sc) => Math.max(max, sc.order ?? -1), -1);
    const nowIso = new Date().toISOString();
    const additions: StudySubchapter[] = names.map((title, idx) => ({
      id: generateId(),
      title,
      completed: false,
      completedAt: null,
      order: maxOrder + 1 + idx,
      createdAt: nowIso,
      updatedAt: nowIso,
    }));

    setSubchapterDrafts((prev) => ({ ...prev, [ch.id]: '' }));
    setExpandedSubchapters((prev) => ({ ...prev, [ch.id]: true }));
    await onSaveChapter({
      ...ch,
      subchaptersEnabled: true,
      subchapters: [...existing, ...additions],
      updatedAt: nowIso,
    });
    const skipNote =
      skippedDuplicates > 0
        ? ` (${skippedDuplicates} duplicate${skippedDuplicates === 1 ? '' : 's'} skipped)`
        : '';
    if (additions.length > 1 || skippedDuplicates > 0) {
      showToast(
        additions.length === 1
          ? `Added subchapter "${additions[0].title}"${skipNote}`
          : `Added ${additions.length} subchapters${skipNote}`
      );
    }
  };

  const handleToggleSubchapterCompleted = async (ch: StudyChapter, sub: StudySubchapter) => {
    const nowIso = new Date().toISOString();
    const nextCompleted = !sub.completed;
    const nextList = getSortedSubchapters(ch).map((item) =>
      item.id === sub.id
        ? {
            ...item,
            completed: nextCompleted,
            completedAt: nextCompleted ? nowIso : null,
            updatedAt: nowIso,
          }
        : item
    );
    await onSaveChapter({
      ...ch,
      subchapters: nextList,
      updatedAt: nowIso,
    });
  };

  const handleSaveEditSubchapter = async (ch: StudyChapter) => {
    if (!editingSubchapter || editingSubchapter.chapterId !== ch.id) return;
    const trimmed = editingSubchapter.title.trim();
    if (!trimmed) {
      setEditingSubchapter(null);
      return;
    }
    const existing = getSortedSubchapters(ch);
    const duplicate = existing.some(
      (sc) =>
        sc.id !== editingSubchapter.subchapterId &&
        sc.title.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (duplicate) {
      showToast('A subchapter with that name already exists');
      return;
    }
    const nowIso = new Date().toISOString();
    const nextList = existing.map((sc) =>
      sc.id === editingSubchapter.subchapterId ? { ...sc, title: trimmed, updatedAt: nowIso } : sc
    );
    setEditingSubchapter(null);
    await onSaveChapter({
      ...ch,
      subchapters: nextList,
      updatedAt: nowIso,
    });
  };

  const handleDeleteSubchapter = async (chapterId: string, subchapterId: string) => {
    const ch = chapters.find((c) => c.id === chapterId);
    if (!ch) return;
    const nowIso = new Date().toISOString();
    const nextList = getSortedSubchapters(ch)
      .filter((sc) => sc.id !== subchapterId)
      .map((sc, idx) => (sc.order === idx ? sc : { ...sc, order: idx, updatedAt: nowIso }));
    if (editingSubchapter?.subchapterId === subchapterId) {
      setEditingSubchapter(null);
    }
    await onSaveChapter({
      ...ch,
      subchapters: nextList,
      updatedAt: nowIso,
    });
    showToast('Subchapter deleted');
  };

  const reorderSubchapters = (chapterId: string, sourceId: string, targetId: string) => {
    if (!sourceId || !targetId || sourceId === targetId) return;
    const ch = chapters.find((c) => c.id === chapterId);
    if (!ch) return;
    const nowIso = new Date().toISOString();
    const reordered = reorderSubchaptersList(getSortedSubchapters(ch), sourceId, targetId, nowIso);
    void onSaveChapter({
      ...ch,
      subchapters: reordered,
      updatedAt: nowIso,
    });
  };

  const reorderSubchaptersRef = useRef(reorderSubchapters);
  reorderSubchaptersRef.current = reorderSubchapters;

  const startSubchapterPointerDrag = (
    e: React.PointerEvent<HTMLElement>,
    chapterId: string,
    subchapterId: string
  ) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    e.stopPropagation();

    clearSubchapterDrag();
    draggingSubchapterRef.current = { chapterId, subchapterId };
    setDraggingSubchapterId(subchapterId);
    setPointerDragPos({ x: e.clientX, y: e.clientY });

    const prevUserSelect = document.body.style.userSelect;
    document.body.style.userSelect = 'none';

    const onPointerMove = (ev: PointerEvent) => {
      setPointerDragPos({ x: ev.clientX, y: ev.clientY });
      const stack = document.elementsFromPoint(ev.clientX, ev.clientY);
      let foundTarget: string | null = null;
      for (const el of stack) {
        const row = (el as HTMLElement).closest?.('[data-study-subchapter-row]') as HTMLElement | null;
        if (row) {
          const rowChapterId = row.getAttribute('data-study-subchapter-chapter');
          const rowSubId = row.getAttribute('data-study-subchapter-row');
          if (rowChapterId === chapterId && rowSubId && rowSubId !== subchapterId) {
            foundTarget = rowSubId;
          }
          break;
        }
      }
      if (dragOverSubchapterRef.current !== foundTarget) {
        dragOverSubchapterRef.current = foundTarget;
        setDragOverSubchapterId(foundTarget);
      }
    };

    const finishDrag = () => {
      const src = draggingSubchapterRef.current;
      const targetId = dragOverSubchapterRef.current;
      clearSubchapterDrag();
      if (src && targetId && src.subchapterId !== targetId) {
        reorderSubchaptersRef.current(src.chapterId, src.subchapterId, targetId);
      }
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('pointercancel', clearSubchapterDrag);
      document.body.style.userSelect = prevUserSelect;
    };

    subchapterPointerCleanupRef.current = cleanup;
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerup', finishDrag, { once: true });
    window.addEventListener('pointercancel', clearSubchapterDrag, { once: true });
  };

  const moveSubchapterByOffset = (ch: StudyChapter, subchapterId: string, delta: -1 | 1) => {
    const list = getSortedSubchapters(ch);
    const idx = list.findIndex((sc) => sc.id === subchapterId);
    const nextIdx = idx + delta;
    if (idx === -1 || nextIdx < 0 || nextIdx >= list.length) return;
    reorderSubchapters(ch.id, subchapterId, list[nextIdx].id);
  };

  const openEditChapterDrawer = (ch: StudyChapter) => {
    setEditingChapter(ch);
    setChapterForm({
      title: ch.title,
      subjectId: ch.subjectId,
      notes: ch.notes || '',
      startDate: ch.startDate || '',
      dueDate: ch.dueDate || '',
      scheduledDates: Array.isArray(ch.scheduledDates) ? [...ch.scheduledDates] : [],
      extraDateInput: '',
      estimatedMinutes: ch.estimatedMinutes > 0 ? String(ch.estimatedMinutes) : '',
      importance: clampImportance(ch.importance),
      completed: ch.completed,
    });
    setChapterDrawerOpen(true);
  };

  const handleSaveChapterForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingChapter) return;
    const title = chapterForm.title.trim();
    if (!title) return;
    const nowIso = new Date().toISOString();
    const normalizedDates = Array.from(new Set(chapterForm.scheduledDates.filter(Boolean))).sort();
    // Ensure dueDate >= startDate if both set
    let startDate = chapterForm.startDate;
    let dueDate = chapterForm.dueDate;
    if (startDate && dueDate && dueDate < startDate) {
      [startDate, dueDate] = [dueDate, startDate];
    }
    await onSaveChapter({
      ...editingChapter,
      title,
      subjectId: chapterForm.subjectId || editingChapter.subjectId,
      notes: chapterForm.notes.trim(),
      startDate,
      dueDate,
      scheduledDates: normalizedDates,
      estimatedMinutes: Math.max(0, Math.round(Number(chapterForm.estimatedMinutes) || 0)),
      importance: clampImportance(chapterForm.importance),
      completed: chapterForm.completed,
      completedAt: chapterForm.completed
        ? editingChapter.completedAt || nowIso
        : null,
      updatedAt: nowIso,
    });
    setChapterDrawerOpen(false);
    showToast('Chapter updated');
  };

  const handleAddExtraScheduledDate = () => {
    const dk = chapterForm.extraDateInput;
    if (!dk) return;
    setChapterForm((prev) => ({
      ...prev,
      scheduledDates: prev.scheduledDates.includes(dk)
        ? prev.scheduledDates
        : [...prev.scheduledDates, dk].sort(),
      extraDateInput: '',
    }));
  };

  const handleFocusChapter = (ch: StudyChapter) => {
    unlockAudio();
    const now = Date.now();
    completionHandledRef.current = false;
    setTimer((prev) => ({
      ...prev,
      subjectId: ch.subjectId,
      chapterId: ch.id,
      running: true,
      anchorMs: now,
      accumulatedMs: prev.chapterId === ch.id ? prev.accumulatedMs : 0,
      startedAtIso: prev.chapterId === ch.id && prev.startedAtIso ? prev.startedAtIso : new Date(now).toISOString(),
      completedNotice: false,
    }));
    showToast(`Studying "${ch.title}"`);
  };

  return (
    <div className="mx-auto w-full max-w-7xl p-2 sm:p-5 lg:p-7 space-y-5 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-[clamp(1.25rem,3.5vw,1.6rem)] font-bold tracking-tight text-[var(--text-primary)] flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-primary)]/12 text-[var(--accent-primary)]">
              <GraduationCap className="h-5 w-5" />
            </span>
            <span className="truncate">Study Tracker</span>
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-[var(--text-secondary)]">
            Organize subjects, chapters, multi-day study plans, and focus sessions offline.
          </p>
        </div>
        <button
          type="button"
          onClick={openNewSubjectDrawer}
          className="inline-flex min-h-[40px] sm:h-10 items-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 text-xs font-semibold text-[var(--accent-primary-fg)] hover:opacity-90 transition-opacity cursor-pointer shrink-0"
        >
          <Plus className="h-4 w-4" />
          New Subject
        </button>
      </div>

      {/* Live Study Timer Card */}
      <StudyLiveTimerCard
        timer={timer}
        setTimer={setTimer}
        subjects={subjects}
        chaptersForTimerSubject={chaptersForTimerSubject}
        settings={settings}
        customMinutes={customMinutes}
        setCustomMinutes={setCustomMinutes}
        sessionNote={sessionNote}
        setSessionNote={setSessionNote}
        onSaveSession={onSaveSession}
        showToast={showToast}
        completionHandledRef={completionHandledRef}
      />

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Progress
            </span>
            <span className="text-xs font-bold tabular-nums text-[var(--color-success-text)]">
              {summary.overallPercent}%
            </span>
          </div>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-[var(--text-primary)]">
            {summary.completedChapters}/{summary.totalChapters}
          </p>
          <div className="mt-2 h-1.5 w-full rounded-full bg-[var(--surface-elevated)] overflow-hidden">
            <div
              className="h-full rounded-full bg-[var(--color-success)] transition-all"
              style={{ width: `${summary.overallPercent}%` }}
            />
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setActiveTab('schedule');
            setScheduleFilter('today');
          }}
          className="text-left rounded-2xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-4 hover:border-[var(--accent-primary)]/50 transition-colors cursor-pointer"
        >
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Due Today
          </span>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-[var(--text-primary)]">
            {summary.todayChapters}
          </p>
          <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
            {summary.upcomingChapters} upcoming
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('schedule');
            setScheduleFilter('overdue');
          }}
          className={`text-left rounded-2xl border p-4 transition-colors cursor-pointer ${
            summary.overdueChapters > 0
              ? 'border-[var(--color-warning-border)] bg-[var(--color-warning-soft)]'
              : 'border-[var(--border-muted)] bg-[var(--surface-card)] hover:border-[var(--color-warning-border)]'
          }`}
        >
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-warning-text)]">
            Overdue
          </span>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-[var(--text-primary)]">
            {summary.overdueChapters}
          </p>
          <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
            {summary.overdueChapters > 0 ? 'Needs attention' : 'All caught up'}
          </p>
        </button>

        <div className="rounded-2xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-4">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Time Studied
          </span>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-[var(--text-primary)]">
            {formatCompactStudyTime(summary.todayStudyMs)}
          </p>
          <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
            Today · {formatCompactStudyTime(summary.totalStudyMs)} total
          </p>
        </div>
      </div>

      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-muted)] pb-3">
        <div className="inline-flex max-w-full overflow-x-auto items-center gap-1 rounded-xl border border-[var(--border-muted)] bg-[var(--surface-elevated)] p-1">
          {[
            { id: 'subjects' as StudyViewTab, label: `Subjects (${subjects.length})`, icon: <BookOpen className="h-3.5 w-3.5" /> },
            { id: 'schedule' as StudyViewTab, label: 'Schedule', icon: <Calendar className="h-3.5 w-3.5" /> },
            { id: 'sessions' as StudyViewTab, label: `Sessions (${sessions.length})`, icon: <Clock className="h-3.5 w-3.5" /> },
          ].map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative inline-flex min-h-[36px] sm:min-h-0 items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isActive
                    ? 'text-[var(--accent-primary-fg)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId={prefersReduced ? undefined : 'study-tab-pill'}
                    transition={SPRING_CONTROL}
                    className="absolute inset-0 rounded-lg bg-[var(--accent-primary)]"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10 inline-flex items-center gap-1.5">
                  {tab.icon}
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeTab === 'subjects' && (
            <div
              role="group"
              aria-label="Subject layout"
              className="inline-flex items-center gap-0.5 rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-0.5"
            >
              {(
                [
                  { id: 'grid' as SubjectLayoutMode, label: 'Grid View', icon: <LayoutGrid className="h-3.5 w-3.5" /> },
                  { id: 'tabs' as SubjectLayoutMode, label: 'Tabs View', icon: <PanelTop className="h-3.5 w-3.5" /> },
                ]
              ).map((opt) => {
                const active = subjectLayout === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSubjectLayout(opt.id)}
                    className={`relative inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId={prefersReduced ? undefined : 'study-subject-layout-pill'}
                        transition={SPRING_CONTROL}
                        className="absolute inset-0 rounded-lg bg-[var(--surface-elevated)] border border-[var(--border-muted)]"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10 inline-flex items-center gap-1.5">
                      {opt.icon}
                      {opt.label}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

        </div>
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={activeTab}
          initial={prefersReduced ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
          transition={VIEW_TRANSITION}
        >
      {/* SUBJECTS TAB */}
      {activeTab === 'subjects' && (
        <div className="space-y-4">
          {/* Fast Enter-to-add subject bar */}
          <form
            onSubmit={(e) => void handleQuickAddSubject(e)}
            className="flex flex-col sm:flex-row sm:flex-nowrap items-stretch sm:items-center gap-2 rounded-2xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-2.5"
          >
            <input
              type="text"
              value={newSubjectName}
              onChange={(e) => setNewSubjectName(e.target.value)}
              placeholder="Quick add subject(s) — e.g., Biology, Chemistry, Physics"
              className="h-10 sm:h-9 flex-1 min-w-0 bg-transparent px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/75 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!newSubjectName.trim()}
              className="inline-flex h-10 sm:h-9 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-4 text-xs font-semibold text-[var(--accent-primary-fg)] hover:opacity-90 disabled:opacity-40 transition-opacity cursor-pointer shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Subject
            </button>
          </form>

          {selectedSubjectIds.size > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/8 px-3.5 py-2.5">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                  {selectedSubjectIds.size} selected
                </span>
                <span className="text-[var(--text-secondary)]">
                  Group 2+ side by side, ungroup, or delete selected subjects.
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (selectedSubjectIds.size === orderedSubjects.length) {
                      setSelectedSubjectIds(new Set());
                    } else {
                      setSelectedSubjectIds(new Set(orderedSubjects.map((s) => s.id)));
                    }
                  }}
                  className="h-8 rounded-lg border border-[var(--border-muted)] bg-[var(--surface-card)] px-2.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] cursor-pointer"
                >
                  {selectedSubjectIds.size === orderedSubjects.length ? 'Clear all' : 'Select all'}
                </button>
                <button
                  type="button"
                  disabled={selectedSubjectIds.size < 2}
                  onClick={() => void handleMergeSelectedSubjects()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3 text-xs font-semibold text-[var(--accent-primary-fg)] hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  title="Group selected subjects side by side"
                >
                  <Columns2 className="h-3.5 w-3.5" />
                  Group{selectedSubjectIds.size >= 2 ? ` (${selectedSubjectIds.size})` : ''}
                </button>
                <button
                  type="button"
                  disabled={selectedGroupedCount === 0}
                  onClick={() => void handleUngroupSelectedSubjects()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-muted)] bg-[var(--surface-card)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  title="Remove selected subjects from their group"
                >
                  <Ungroup className="h-3.5 w-3.5" />
                  Ungroup
                </button>
                <button
                  type="button"
                  onClick={handleRequestDeleteSelectedSubjects}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--color-error-border)] bg-[var(--color-error-soft)] px-3 text-xs font-semibold text-[var(--color-error-text)] hover:opacity-90 cursor-pointer"
                  title="Delete selected subjects"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete ({selectedSubjectIds.size})
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedSubjectIds(new Set())}
                  className="h-8 rounded-lg border border-[var(--border-muted)] bg-[var(--surface-card)] px-2.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] cursor-pointer"
                  title="Clear selection"
                >
                  Clear
                </button>
              </div>
            </div>
          )}

          {orderedSubjects.length === 0 ? (
            <div className="rounded-2xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-12 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-primary)]/12 text-[var(--accent-primary)]">
                <BookOpen className="h-6 w-6" />
              </div>
              <h3 className="mt-4 font-display text-base font-semibold text-[var(--text-primary)]">
                Start your study plan
              </h3>
              <p className="mt-1 text-xs text-[var(--text-secondary)] max-w-sm mx-auto">
                Add your first subject above, then press Enter to rapidly list chapters, schedule study dates, and track focus sessions offline.
              </p>
            </div>
          ) : (() => {
            const renderSubjectCard = (
              subject: StudySubject,
              widgetIdx: number,
              isTabsSingle: boolean,
              options?: { inGroup?: boolean }
            ) => {
              const inGroup = Boolean(options?.inGroup);
              const subjChapters = chaptersBySubject.get(subject.id) || [];
              const stats = progressBySubject.get(subject.id) || {
                totalChapters: 0,
                completedChapters: 0,
                percent: 0,
                overdueChapters: 0,
                totalStudyMs: 0,
              };
              const expanded = isTabsSingle ? true : expandedSubjects[subject.id] !== false;
              const isSelected = selectedSubjectIds.has(subject.id);
              const isDraggingThis = !isTabsSingle && !inGroup && draggingSubjectId === subject.id;
              const isDropTarget =
                !isTabsSingle &&
                !inGroup &&
                dragOverSubjectId === subject.id &&
                draggingSubjectId !== null &&
                draggingSubjectId !== subject.id;

              return (
                <motion.article
                  key={subject.id}
                  data-study-subject-card={isTabsSingle ? undefined : subject.id}
                  data-study-widget-key={isTabsSingle || inGroup ? undefined : subject.id}
                  layout={prefersReduced || isTabsSingle || inGroup ? false : 'position'}
                  transition={prefersReduced ? { duration: 0 } : SPRING_LAYOUT}
                  animate={{
                    scale: isDraggingThis ? 0.97 : isDropTarget ? 1.01 : 1,
                    opacity: isDraggingThis ? 0.55 : 1,
                  }}
                  className={`flex flex-col rounded-2xl border bg-[var(--surface-card)] overflow-hidden min-w-0 transition-colors ${
                    isSelected
                      ? 'border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/35'
                      : isDropTarget
                      ? 'border-dashed border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/35 shadow-md'
                      : isDraggingThis
                      ? 'border-[var(--accent-primary)]/60 ring-2 ring-[var(--accent-primary)]/25 shadow-lg'
                      : 'border-[var(--border-muted)]'
                  }`}
                >
                  {/* Subject Header */}
                  <div className="border-b border-[var(--border-muted)]/70 px-3.5 py-3 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-1.5 min-w-0 flex-1">
                        {!isTabsSingle && !inGroup && (
                          <button
                            type="button"
                            onPointerDown={(e) => startSubjectPointerDrag(e, subject.id)}
                            onKeyDown={(e) => {
                              if ((e.key === 'ArrowLeft' || e.key === 'ArrowUp') && widgetIdx > 0) {
                                e.preventDefault();
                                moveSubjectByOffset(subject.id, -1);
                              } else if (
                                (e.key === 'ArrowRight' || e.key === 'ArrowDown') &&
                                widgetIdx < gridWidgets.length - 1
                              ) {
                                e.preventDefault();
                                moveSubjectByOffset(subject.id, 1);
                              }
                            }}
                            style={{ touchAction: 'none' }}
                            aria-label={`Drag ${subject.name} to reorder, or use arrow keys`}
                            title="Drag to rearrange subject (or use arrow keys)"
                            className="mt-0.5 flex h-8 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--text-secondary)]/80 hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] cursor-grab active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-[var(--accent-primary)] select-none"
                          >
                            <GripVertical className="h-4 w-4" />
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={
                            isTabsSingle
                              ? undefined
                              : () =>
                                  setExpandedSubjects((prev) => ({
                                    ...prev,
                                    [subject.id]: !expanded,
                                  }))
                          }
                          className={`flex items-start gap-2 min-w-0 flex-1 text-left ${
                            isTabsSingle ? 'cursor-default' : 'cursor-pointer'
                          }`}
                        >
                          {!isTabsSingle && (
                            <span className="mt-0.5 shrink-0 text-[var(--text-secondary)]">
                              {expanded ? (
                                <ChevronDown className="h-4 w-4" />
                              ) : (
                                <ChevronRight className="h-4 w-4" />
                              )}
                            </span>
                          )}
                          <span
                            className="mt-1.5 h-3 w-3 rounded-full shrink-0"
                            style={{ backgroundColor: subject.color }}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <h2 className="font-display text-sm sm:text-base font-bold text-[var(--text-primary)] break-words">
                                {subject.name}
                              </h2>
                              <StarRating
                                value={subject.importance}
                                onChange={(next) => void handleRateSubject(subject, next)}
                                ariaLabel={`Importance rating for ${subject.name}`}
                                size="xs"
                              />
                              {subject.code && (
                                <span className="rounded bg-[var(--surface-elevated)] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[var(--text-secondary)] shrink-0">
                                  {subject.code}
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[var(--text-secondary)]">
                              <span className="tabular-nums">
                                {stats.completedChapters}/{stats.totalChapters} done ({stats.percent}%)
                              </span>
                              {stats.totalStudyMs > 0 && (
                                <>
                                  <span>·</span>
                                  <span className="tabular-nums">
                                    {formatCompactStudyTime(stats.totalStudyMs)}
                                  </span>
                                </>
                              )}
                              {subject.targetDate && (
                                <>
                                  <span>·</span>
                                  <span>Due {subject.targetDate}</span>
                                </>
                              )}
                            </div>
                          </div>
                        </button>
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSubjectSelection(subject.id)}
                          onClick={(e) => e.stopPropagation()}
                          aria-label={`Select ${subject.name}`}
                          title={`Select ${subject.name} to group, ungroup, or delete`}
                          className="mr-1 h-4 w-4 rounded border-[var(--input-border)] accent-[var(--accent-primary)] cursor-pointer shrink-0"
                        />
                        <button
                          type="button"
                          onClick={() => openEditSubjectDrawer(subject)}
                          className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] cursor-pointer"
                          aria-label={`Edit ${subject.name}`}
                          title="Edit subject"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDelete({
                              kind: 'subject',
                              id: subject.id,
                              label: subject.name,
                              extraCount: subjChapters.length,
                            })
                          }
                          className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--color-error-soft)] hover:text-[var(--color-error-text)] cursor-pointer"
                          aria-label={`Delete ${subject.name}`}
                          title="Delete subject"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-1.5 rounded-full bg-[var(--surface-elevated)] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{ width: `${stats.percent}%`, backgroundColor: subject.color }}
                        />
                      </div>
                      {stats.overdueChapters > 0 && (
                        <span className="inline-flex items-center gap-1 rounded bg-[var(--color-warning-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--color-warning-text)] shrink-0">
                          <AlertCircle className="h-3 w-3" />
                          {stats.overdueChapters}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Chapters List */}
                  <AnimatePresence initial={false}>
                    {expanded && (
                      <motion.div
                        key={`${subject.id}-chapters`}
                        initial={prefersReduced || isTabsSingle ? false : { opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={prefersReduced || isTabsSingle ? { opacity: 0 } : { opacity: 0, height: 0 }}
                        transition={VIEW_TRANSITION}
                        className="overflow-hidden"
                      >
                        <div className="flex flex-col gap-2 p-3">
                          {subjChapters.length > 1 && (
                            <div className="flex items-center justify-between gap-2 pb-1">
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--text-secondary)]">
                                <ArrowUpDown className="h-3 w-3" />
                                Sort chapters
                              </span>
                              <select
                                value={subject.chapterSort || 'custom'}
                                onChange={(e) =>
                                  void handleChangeChapterSort(
                                    subject,
                                    e.target.value as ChapterSortMode
                                  )
                                }
                                aria-label={`Sort chapters for ${subject.name}`}
                                className="h-7 rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2 text-[11px] font-medium text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none cursor-pointer"
                              >
                                <option value="custom">Custom order</option>
                                <option value="importance_desc">Importance: high → low</option>
                                <option value="importance_asc">Importance: low → high</option>
                                <option value="alphabetical">Alphabetical (A–Z)</option>
                              </select>
                            </div>
                          )}

                          {subjChapters.length === 0 ? (
                            <p className="rounded-xl border border-dashed border-[var(--border-muted)] px-3 py-4 text-center text-xs text-[var(--text-secondary)]">
                              No chapters yet. Add one or separate multiple with commas below.
                            </p>
                          ) : (
                            <LayoutGroup id={`study-chapters-${subject.id}`}>
                              <motion.div
                                layoutScroll
                                className={`space-y-2 overflow-y-auto pr-0.5 ${
                                  isTabsSingle ? 'max-h-[520px]' : 'max-h-[380px]'
                                }`}
                              >
                                {subjChapters.map((ch, chIdx) => {
                                  const state = getChapterScheduleState(ch, todayKey);
                                  const isFocused = timer.running && timer.chapterId === ch.id;
                                  const isChapterDragging = draggingChapterId === ch.id;
                                  const isChapterDropTarget =
                                    dragOverChapterId === ch.id &&
                                    draggingChapterId !== null &&
                                    draggingChapterId !== ch.id &&
                                    draggingChapterRef.current?.subjectId === subject.id;
                                  const subEnabled = isSubchaptersEnabled(ch);
                                  const subList = subEnabled ? getSortedSubchapters(ch) : [];
                                  const subStats = subEnabled ? getSubchapterStats(ch) : null;
                                  const subExpanded = subEnabled && Boolean(expandedSubchapters[ch.id]);
                                  return (
                                    <motion.div
                                      key={ch.id}
                                      data-study-chapter-row={ch.id}
                                      data-study-chapter-subject={subject.id}
                                      layout={prefersReduced ? false : 'position'}
                                      transition={
                                        prefersReduced
                                          ? { duration: 0 }
                                          : {
                                              layout: REORDER_TRANSITION,
                                              opacity: { duration: 0.16, ease: EASE_APPLE },
                                              scale: { duration: 0.16, ease: EASE_APPLE },
                                            }
                                      }
                                      animate={{
                                        opacity: isChapterDragging
                                          ? 0.52
                                          : ch.completed && !isChapterDropTarget && !isFocused
                                          ? 0.75
                                          : 1,
                                        scale: isChapterDragging
                                          ? 0.985
                                          : isChapterDropTarget
                                          ? 1.006
                                          : 1,
                                      }}
                                      className={`flex flex-col gap-2 rounded-xl border px-2.5 py-2.5 transition-colors will-change-transform ${
                                        isChapterDropTarget
                                          ? 'border-dashed border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/35'
                                          : isChapterDragging
                                          ? 'border-[var(--accent-primary)]/60 shadow-md'
                                          : state === 'overdue'
                                          ? 'border-[var(--color-warning-border)] bg-[var(--color-warning-soft)]'
                                          : isFocused
                                          ? 'border-[var(--accent-primary)]/50 bg-[var(--accent-primary)]/8'
                                          : ch.completed
                                          ? 'border-[var(--border-muted)]/60 bg-[var(--surface-elevated)]/40'
                                          : 'border-[var(--border-muted)] bg-[var(--app-background)]/40 hover:bg-[var(--surface-hover)]/40'
                                      }`}
                                    >
                                    <div className="flex items-start gap-1.5 min-w-0">
                                      <button
                                        type="button"
                                        onPointerDown={(e) =>
                                          startChapterPointerDrag(e, subject.id, ch.id)
                                        }
                                        onKeyDown={(e) => {
                                          if (e.key === 'ArrowUp' && chIdx > 0) {
                                            e.preventDefault();
                                            moveChapterByOffset(subject.id, ch.id, -1);
                                          } else if (
                                            e.key === 'ArrowDown' &&
                                            chIdx < subjChapters.length - 1
                                          ) {
                                            e.preventDefault();
                                            moveChapterByOffset(subject.id, ch.id, 1);
                                          }
                                        }}
                                        style={{ touchAction: 'none' }}
                                        aria-label={`Drag ${ch.title} to reorder, or use arrow keys`}
                                        title="Drag to reorder chapter (or use arrow keys)"
                                        className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded text-[var(--text-secondary)]/70 hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] cursor-grab active:cursor-grabbing select-none"
                                      >
                                        <GripVertical className="h-3.5 w-3.5" />
                                      </button>
                                      <input
                                        type="checkbox"
                                        checked={ch.completed}
                                        onChange={() => void toggleChapterCompleted(ch)}
                                        aria-label={`Mark ${ch.title} as ${ch.completed ? 'incomplete' : 'completed'}`}
                                        className="mt-0.5 h-4 w-4 rounded border-[var(--input-border)] accent-[var(--color-success)] cursor-pointer shrink-0"
                                      />
                                      <div className="min-w-0 flex-1">
                                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                                          <p
                                            className={`text-xs sm:text-sm font-medium leading-snug break-words ${
                                              ch.completed
                                                ? 'line-through text-[var(--text-secondary)]'
                                                : 'text-[var(--text-primary)]'
                                            }`}
                                          >
                                            {ch.title}
                                          </p>
                                          <StarRating
                                            value={ch.importance}
                                            onChange={(next) => void handleRateChapter(ch, next)}
                                            ariaLabel={`Importance rating for ${ch.title}`}
                                            size="xs"
                                          />
                                        </div>
                                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">
                                          <span
                                            className={
                                              state === 'overdue'
                                                ? 'font-semibold text-[var(--color-warning-text)]'
                                                : state === 'today'
                                                ? 'font-semibold text-[var(--accent-primary)]'
                                                : 'text-[var(--text-secondary)]'
                                            }
                                          >
                                            {state === 'overdue'
                                              ? `Overdue · ${getChapterDateSummary(ch)}`
                                              : state === 'today'
                                              ? `Today · ${getChapterDateSummary(ch)}`
                                              : getChapterDateSummary(ch)}
                                          </span>
                                          {ch.estimatedMinutes > 0 && (
                                            <span className="text-[var(--text-secondary)] tabular-nums">
                                              · ~{ch.estimatedMinutes}m
                                            </span>
                                          )}
                                        </div>
                                      </div>
                                    </div>

                                    <div className="flex items-center justify-between gap-1 pl-11">
                                      <div>
                                        {!ch.completed && (
                                          <motion.button
                                            type="button"
                                            whileTap={prefersReduced ? undefined : BUTTON_TAP}
                                            onClick={() => handleFocusChapter(ch)}
                                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-muted)] bg-[var(--surface-card)] px-2 py-1 text-[11px] font-semibold text-[var(--accent-primary)] hover:bg-[var(--accent-primary)] hover:text-[var(--accent-primary-fg)] transition-colors cursor-pointer"
                                            title="Start focus timer for this chapter"
                                          >
                                            <Play className="h-3 w-3" />
                                            Focus
                                          </motion.button>
                                        )}
                                      </div>
                                      <div className="flex items-center gap-0.5">
                                        <button
                                          type="button"
                                          aria-pressed={subEnabled}
                                          onClick={() => void handleToggleSubchaptersEnabled(ch)}
                                          className={`rounded-lg p-1.5 transition-colors cursor-pointer ${
                                            subEnabled
                                              ? 'bg-[var(--accent-primary)]/12 text-[var(--accent-primary)] hover:bg-[var(--accent-primary)]/20'
                                              : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
                                          }`}
                                          aria-label={
                                            subEnabled
                                              ? `Disable subchapters for ${ch.title}`
                                              : `Enable subchapters for ${ch.title}`
                                          }
                                          title={subEnabled ? 'Hide subchapters' : 'Enable subchapters'}
                                        >
                                          <ListTree className="h-3.5 w-3.5" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => openEditChapterDrawer(ch)}
                                          className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] cursor-pointer"
                                          aria-label={`Edit ${ch.title}`}
                                          title="Edit chapter"
                                        >
                                          <Pencil className="h-3.5 w-3.5" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setConfirmDelete({
                                              kind: 'chapter',
                                              id: ch.id,
                                              label: ch.title,
                                            })
                                          }
                                          className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--color-error-soft)] hover:text-[var(--color-error-text)] cursor-pointer"
                                          aria-label={`Delete ${ch.title}`}
                                          title="Delete chapter"
                                        >
                                          <Trash2 className="h-3.5 w-3.5" />
                                        </button>
                                      </div>
                                    </div>

                                    {/* Optional Expandable Subchapters Section */}
                                    {subEnabled && (
                                      <div className="mt-0.5 ml-6 rounded-lg border border-[var(--border-muted)]/75 bg-[var(--surface-card)]/70 overflow-hidden">
                                        <button
                                          type="button"
                                          aria-expanded={subExpanded}
                                          onClick={() =>
                                            setExpandedSubchapters((prev) => ({
                                              ...prev,
                                              [ch.id]: !prev[ch.id],
                                            }))
                                          }
                                          className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]/60 hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                                        >
                                          <span className="inline-flex items-center gap-1 min-w-0">
                                            {subExpanded ? (
                                              <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                                            ) : (
                                              <ChevronRight className="h-3.5 w-3.5 shrink-0" />
                                            )}
                                            <span className="truncate">Subchapters</span>
                                          </span>
                                          <span className="tabular-nums text-[10px] font-semibold text-[var(--text-secondary)] shrink-0">
                                            {subStats?.completed ?? 0}/{subStats?.total ?? 0}
                                          </span>
                                        </button>

                                        <AnimatePresence initial={false}>
                                          {subExpanded && (
                                            <motion.div
                                              key={`${ch.id}-subchapters`}
                                              initial={prefersReduced ? false : { opacity: 0, height: 0 }}
                                              animate={{ opacity: 1, height: 'auto' }}
                                              exit={prefersReduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
                                              transition={VIEW_TRANSITION}
                                              className="overflow-hidden border-t border-[var(--border-muted)]/60"
                                            >
                                              <div className="space-y-1.5 p-2">
                                                {subList.length === 0 ? (
                                                  <p className="px-1 py-1 text-[11px] text-[var(--text-secondary)]">
                                                    No subchapters yet. Add one below (or separate with commas).
                                                  </p>
                                                ) : (
                                                  <LayoutGroup id={`study-subchapters-${ch.id}`}>
                                                    <div className="space-y-1">
                                                      {subList.map((sc, scIdx) => {
                                                        const isEditingThis =
                                                          editingSubchapter?.chapterId === ch.id &&
                                                          editingSubchapter?.subchapterId === sc.id;
                                                        const isSubDragging = draggingSubchapterId === sc.id;
                                                        const isSubDropTarget =
                                                          dragOverSubchapterId === sc.id &&
                                                          draggingSubchapterId !== null &&
                                                          draggingSubchapterId !== sc.id &&
                                                          draggingSubchapterRef.current?.chapterId === ch.id;
                                                        return (
                                                          <motion.div
                                                            key={sc.id}
                                                            data-study-subchapter-row={sc.id}
                                                            data-study-subchapter-chapter={ch.id}
                                                            layout={prefersReduced ? false : 'position'}
                                                            transition={
                                                              prefersReduced
                                                                ? { duration: 0 }
                                                                : {
                                                                    layout: REORDER_TRANSITION,
                                                                    opacity: { duration: 0.14, ease: EASE_APPLE },
                                                                    scale: { duration: 0.14, ease: EASE_APPLE },
                                                                  }
                                                            }
                                                            animate={{
                                                              opacity: isSubDragging
                                                                ? 0.52
                                                                : sc.completed && !isSubDropTarget
                                                                ? 0.75
                                                                : 1,
                                                              scale: isSubDragging
                                                                ? 0.985
                                                                : isSubDropTarget
                                                                ? 1.008
                                                                : 1,
                                                            }}
                                                            className={`flex items-center gap-1 rounded-lg border px-1.5 py-1 transition-colors will-change-transform ${
                                                              isSubDropTarget
                                                                ? 'border-dashed border-[var(--accent-primary)] ring-1 ring-[var(--accent-primary)]/40'
                                                                : isSubDragging
                                                                ? 'border-[var(--accent-primary)]/60 shadow-sm'
                                                                : sc.completed
                                                                ? 'border-transparent bg-[var(--surface-elevated)]/40'
                                                                : 'border-[var(--border-muted)]/60 bg-[var(--app-background)]/45 hover:bg-[var(--surface-hover)]/40'
                                                            }`}
                                                          >
                                                          <button
                                                            type="button"
                                                            onPointerDown={(e) =>
                                                              startSubchapterPointerDrag(e, ch.id, sc.id)
                                                            }
                                                            onKeyDown={(e) => {
                                                              if (e.key === 'ArrowUp' && scIdx > 0) {
                                                                e.preventDefault();
                                                                moveSubchapterByOffset(ch, sc.id, -1);
                                                              } else if (
                                                                e.key === 'ArrowDown' &&
                                                                scIdx < subList.length - 1
                                                              ) {
                                                                e.preventDefault();
                                                                moveSubchapterByOffset(ch, sc.id, 1);
                                                              }
                                                            }}
                                                            style={{ touchAction: 'none' }}
                                                            aria-label={`Drag ${sc.title} to reorder, or use arrow keys`}
                                                            title="Drag to reorder subchapter (or use arrow keys)"
                                                            className="flex h-5 w-4 shrink-0 items-center justify-center rounded text-[var(--text-secondary)]/70 hover:text-[var(--text-primary)] cursor-grab active:cursor-grabbing select-none"
                                                          >
                                                            <GripVertical className="h-3 w-3" />
                                                          </button>
                                                          <input
                                                            type="checkbox"
                                                            checked={sc.completed}
                                                            onChange={() =>
                                                              void handleToggleSubchapterCompleted(ch, sc)
                                                            }
                                                            aria-label={`Mark ${sc.title} as ${sc.completed ? 'incomplete' : 'completed'}`}
                                                            className="h-3.5 w-3.5 rounded border-[var(--input-border)] accent-[var(--color-success)] cursor-pointer shrink-0"
                                                          />
                                                          {isEditingThis ? (
                                                            <div className="flex flex-1 items-center gap-1 min-w-0">
                                                              <input
                                                                type="text"
                                                                autoFocus
                                                                value={editingSubchapter.title}
                                                                onChange={(e) =>
                                                                  setEditingSubchapter((prev) =>
                                                                    prev
                                                                      ? { ...prev, title: e.target.value }
                                                                      : null
                                                                  )
                                                                }
                                                                onKeyDown={(e) => {
                                                                  if (e.key === 'Enter') {
                                                                    e.preventDefault();
                                                                    void handleSaveEditSubchapter(ch);
                                                                  } else if (e.key === 'Escape') {
                                                                    e.preventDefault();
                                                                    setEditingSubchapter(null);
                                                                  }
                                                                }}
                                                                aria-label={`Rename subchapter ${sc.title}`}
                                                                className="h-6 flex-1 min-w-0 rounded border border-[var(--accent-primary)] bg-[var(--app-background)] px-1.5 text-xs text-[var(--text-primary)] focus:outline-none"
                                                              />
                                                              <button
                                                                type="button"
                                                                onClick={() =>
                                                                  void handleSaveEditSubchapter(ch)
                                                                }
                                                                className="rounded p-1 text-[var(--color-success-text)] hover:bg-[var(--color-success-soft)] cursor-pointer"
                                                                aria-label="Save subchapter name"
                                                                title="Save"
                                                              >
                                                                <Check className="h-3 w-3" />
                                                              </button>
                                                              <button
                                                                type="button"
                                                                onClick={() => setEditingSubchapter(null)}
                                                                className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] cursor-pointer"
                                                                aria-label="Cancel editing subchapter"
                                                                title="Cancel"
                                                              >
                                                                <X className="h-3 w-3" />
                                                              </button>
                                                            </div>
                                                          ) : (
                                                            <>
                                                              <span
                                                                className={`flex-1 min-w-0 text-xs leading-snug break-words ${
                                                                  sc.completed
                                                                    ? 'line-through text-[var(--text-secondary)]'
                                                                    : 'text-[var(--text-primary)]'
                                                                }`}
                                                              >
                                                                {sc.title}
                                                              </span>
                                                              <button
                                                                type="button"
                                                                onClick={() =>
                                                                  setEditingSubchapter({
                                                                    chapterId: ch.id,
                                                                    subchapterId: sc.id,
                                                                    title: sc.title,
                                                                  })
                                                                }
                                                                className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
                                                                aria-label={`Edit subchapter ${sc.title}`}
                                                                title="Edit subchapter"
                                                              >
                                                                <Pencil className="h-3 w-3" />
                                                              </button>
                                                              <button
                                                                type="button"
                                                                onClick={() =>
                                                                  setConfirmDelete({
                                                                    kind: 'subchapter',
                                                                    id: sc.id,
                                                                    parentChapterId: ch.id,
                                                                    label: sc.title,
                                                                  })
                                                                }
                                                                className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--color-error-soft)] hover:text-[var(--color-error-text)] cursor-pointer shrink-0"
                                                                aria-label={`Delete subchapter ${sc.title}`}
                                                                title="Delete subchapter"
                                                              >
                                                                <Trash2 className="h-3 w-3" />
                                                              </button>
                                                            </>
                                                          )}
                                                          </motion.div>
                                                        );
                                                      })}
                                                    </div>
                                                  </LayoutGroup>
                                                )}

                                                <div className="flex items-center gap-1.5 pt-1">
                                                  <input
                                                    type="text"
                                                    value={subchapterDrafts[ch.id] || ''}
                                                    onChange={(e) =>
                                                      setSubchapterDrafts((prev) => ({
                                                        ...prev,
                                                        [ch.id]: e.target.value,
                                                      }))
                                                    }
                                                    onKeyDown={(e) => {
                                                      if (e.key === 'Enter') {
                                                        e.preventDefault();
                                                        void handleAddSubchapters(ch);
                                                      }
                                                    }}
                                                    placeholder="Add subchapter(s)..."
                                                    aria-label={`Add subchapter to ${ch.title}`}
                                                    className="h-7 flex-1 min-w-0 rounded-lg border border-dashed border-[var(--input-border)] bg-[var(--app-background)]/70 px-2 text-[11px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/75 focus:border-solid focus:border-[var(--accent-primary)] focus:outline-none"
                                                  />
                                                  <button
                                                    type="button"
                                                    disabled={!(subchapterDrafts[ch.id] || '').trim()}
                                                    onClick={() => void handleAddSubchapters(ch)}
                                                    className="inline-flex h-7 items-center justify-center rounded-lg border border-[var(--border-muted)] bg-[var(--surface-elevated)] px-2 text-[11px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-40 cursor-pointer shrink-0"
                                                    aria-label={`Add subchapter to ${ch.title}`}
                                                    title="Add subchapter(s)"
                                                  >
                                                    <Plus className="h-3 w-3" />
                                                  </button>
                                                </div>
                                              </div>
                                            </motion.div>
                                          )}
                                        </AnimatePresence>
                                      </div>
                                    )}
                                    </motion.div>
                                  );
                                })}
                              </motion.div>
                            </LayoutGroup>
                          )}

                          {/* Fast Enter-to-add Chapter Input */}
                          <div className="flex flex-col gap-2 pt-2 border-t border-[var(--border-muted)]/60">
                            <input
                              type="text"
                              value={chapterDrafts[subject.id] || ''}
                              onChange={(e) =>
                                setChapterDrafts((prev) => ({
                                  ...prev,
                                  [subject.id]: e.target.value,
                                }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  void handleQuickAddChapter(subject.id);
                                }
                              }}
                              placeholder="Add chapter(s) — e.g., Chapter 1, Chapter 2, Chapter 3"
                              className="h-9 w-full rounded-xl border border-dashed border-[var(--input-border)] bg-[var(--app-background)]/60 px-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/75 focus:border-solid focus:border-[var(--accent-primary)] focus:outline-none"
                            />
                            <div className="flex items-center gap-2">
                              <input
                                type="date"
                                min="1900-01-01"
                                max="9999-12-31"
                                value={chapterDueDrafts[subject.id] || ''}
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  const normalized = raw.replace(/^(\d{4})\d+-/, '$1-');
                                  setChapterDueDrafts((prev) => ({
                                    ...prev,
                                    [subject.id]: normalized,
                                  }));
                                }}
                                aria-label={`Optional due date for new chapter in ${subject.name}`}
                                className="h-8 flex-1 min-w-0 rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2 text-xs text-[var(--text-secondary)] focus:border-[var(--accent-primary)] focus:outline-none"
                              />
                              <button
                                type="button"
                                disabled={!(chapterDrafts[subject.id] || '').trim()}
                                onClick={() => void handleQuickAddChapter(subject.id)}
                                className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border-muted)] bg-[var(--surface-elevated)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-40 cursor-pointer shrink-0"
                              >
                                <Plus className="h-3.5 w-3.5" />
                                Add
                              </button>
                            </div>
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.article>
              );
            };

            const tabSubjectsOrdered = gridWidgets.flatMap((w) => w.subjects);
            const activeTabSubject =
              tabSubjectsOrdered.find((s) => s.id === selectedSubjectTabId) ||
              tabSubjectsOrdered[0];
            const activeTabWidget =
              gridWidgets.find((w) => w.subjects.some((s) => s.id === activeTabSubject.id)) ||
              gridWidgets[0];
            const activeTabWidgetIndex = gridWidgets.findIndex(
              (w) => w.key === activeTabWidget.key
            );

            const draggingWidgetObj = draggingSubjectId
              ? gridWidgets.find((w) => w.key === draggingSubjectId) || null
              : null;

            const draggingChapterObj = draggingChapterId
              ? chapters.find((c) => c.id === draggingChapterId) || null
              : null;

            const draggingSubchapterParent =
              draggingSubchapterId && draggingSubchapterRef.current
                ? chapters.find((c) => c.id === draggingSubchapterRef.current?.chapterId) || null
                : null;
            const draggingSubchapterObj = draggingSubchapterParent
              ? getSortedSubchapters(draggingSubchapterParent).find(
                  (sc) => sc.id === draggingSubchapterId
                ) || null
              : null;

            const renderSubjectTabButton = (subject: StudySubject) => {
              const stats = progressBySubject.get(subject.id) || {
                totalChapters: 0,
                completedChapters: 0,
                percent: 0,
                overdueChapters: 0,
                totalStudyMs: 0,
              };
              const selected = activeTabSubject.id === subject.id;
              const isChecked = selectedSubjectIds.has(subject.id);
              return (
                <button
                  key={subject.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setSelectedSubjectTabId(subject.id)}
                  className={`relative inline-flex items-center gap-2 whitespace-nowrap shrink-0 min-h-[38px] rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                    selected
                      ? 'text-[var(--text-primary)]'
                      : isChecked
                      ? 'border border-[var(--accent-primary)]/45 bg-[var(--accent-primary)]/10 text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]/60 hover:text-[var(--text-primary)]'
                  }`}
                >
                  {selected && (
                    <motion.span
                      layoutId={prefersReduced ? undefined : 'study-selected-subject-pill'}
                      transition={SPRING_CONTROL}
                      className="absolute inset-0 rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] shadow-xs"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10 inline-flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: subject.color }}
                    />
                    <span>{subject.name}</span>
                    <span className="tabular-nums text-[11px] text-[var(--text-secondary)]">
                      {stats.completedChapters}/{stats.totalChapters}
                    </span>
                    {stats.overdueChapters > 0 && (
                      <span className="inline-flex items-center rounded bg-[var(--color-warning-soft)] px-1 py-0.5 text-[10px] font-semibold text-[var(--color-warning-text)]">
                        {stats.overdueChapters}
                      </span>
                    )}
                  </span>
                </button>
              );
            };

            return (
              <>
              <AnimatePresence mode="wait" initial={false}>
                {subjectLayout === 'grid' ? (
                  <motion.div
                    key="subjects-grid"
                    initial={prefersReduced ? false : { opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -3 }}
                    transition={VIEW_TRANSITION}
                    className="grid gap-4 items-start grid-flow-row-dense [grid-template-columns:repeat(auto-fill,minmax(min(100%,280px),1fr))]"
                  >
                    {gridWidgets.map((widget, wIdx) => {
                      if (widget.kind === 'single') {
                        return renderSubjectCard(widget.subject, wIdx, false);
                      }

                      const isGroupDragging = draggingSubjectId === widget.key;
                      const isGroupDropTarget =
                        dragOverSubjectId === widget.key &&
                        draggingSubjectId !== null &&
                        draggingSubjectId !== widget.key;
                      const spanClass =
                        widget.subjects.length >= 3
                          ? 'col-span-full'
                          : 'md:col-span-2';
                      const innerGridClass =
                        widget.subjects.length >= 3
                          ? 'grid gap-3 items-start grid-cols-1 md:grid-cols-2 lg:grid-cols-3'
                          : 'grid gap-3 items-start grid-cols-1 md:grid-cols-2';
                      const groupTitle = widget.subjects.map((s) => s.name).join(' · ');

                      return (
                        <motion.section
                          key={widget.key}
                          data-study-widget-key={widget.key}
                          layout={prefersReduced ? false : 'position'}
                          transition={prefersReduced ? { duration: 0 } : SPRING_LAYOUT}
                          animate={{
                            scale: isGroupDragging ? 0.985 : isGroupDropTarget ? 1.005 : 1,
                            opacity: isGroupDragging ? 0.55 : 1,
                          }}
                          className={`${spanClass} min-w-0 rounded-2xl border p-2.5 space-y-2.5 bg-[var(--surface-elevated)]/55 transition-colors ${
                            isGroupDropTarget
                              ? 'border-dashed border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/35 shadow-md'
                              : isGroupDragging
                              ? 'border-[var(--accent-primary)]/60 ring-2 ring-[var(--accent-primary)]/25 shadow-lg'
                              : 'border-[var(--border-muted)]'
                          }`}
                        >
                          {/* Grouped Widget Header */}
                          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                            <div className="flex items-center gap-1.5 min-w-0 flex-1">
                              <button
                                type="button"
                                onPointerDown={(e) => startSubjectPointerDrag(e, widget.key)}
                                onKeyDown={(e) => {
                                  if ((e.key === 'ArrowLeft' || e.key === 'ArrowUp') && wIdx > 0) {
                                    e.preventDefault();
                                    moveSubjectByOffset(widget.key, -1);
                                  } else if (
                                    (e.key === 'ArrowRight' || e.key === 'ArrowDown') &&
                                    wIdx < gridWidgets.length - 1
                                  ) {
                                    e.preventDefault();
                                    moveSubjectByOffset(widget.key, 1);
                                  }
                                }}
                                style={{ touchAction: 'none' }}
                                aria-label={`Drag grouped widget ${groupTitle} to reorder, or use arrow keys`}
                                title="Drag to move entire group (or use arrow keys)"
                                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--text-secondary)]/85 hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] cursor-grab active:cursor-grabbing select-none"
                              >
                                <GripVertical className="h-4 w-4" />
                              </button>
                              <span className="inline-flex items-center gap-1.5 min-w-0 text-xs font-semibold text-[var(--text-primary)]">
                                <Columns2 className="h-3.5 w-3.5 text-[var(--accent-primary)] shrink-0" />
                                <span className="truncate">{groupTitle}</span>
                              </span>
                              <span className="rounded-md bg-[var(--surface-card)] border border-[var(--border-muted)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)] tabular-nums shrink-0">
                                {widget.subjects.length} merged
                              </span>
                            </div>

                            <button
                              type="button"
                              onClick={() => void handleUngroupSubjects(widget.groupId)}
                              className="inline-flex h-7 items-center gap-1 rounded-lg border border-[var(--border-muted)] bg-[var(--surface-card)] px-2.5 text-[11px] font-semibold text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] transition-colors cursor-pointer shrink-0"
                              title="Ungroup into separate subject widgets"
                            >
                              <Ungroup className="h-3 w-3" />
                              Ungroup
                            </button>
                          </div>

                          {/* Side-by-side member subjects */}
                          <div className={innerGridClass}>
                            {widget.subjects.map((member) =>
                              renderSubjectCard(member, wIdx, false, { inGroup: true })
                            )}
                          </div>
                        </motion.section>
                      );
                    })}

                    {draggingWidgetObj && pointerDragPos && (
                      <div
                        aria-hidden="true"
                        style={{
                          left: pointerDragPos.x + 12,
                          top: pointerDragPos.y + 12,
                        }}
                        className="pointer-events-none fixed z-[90] flex items-center gap-2 rounded-xl border border-[var(--accent-primary)]/60 bg-[var(--surface-card)] px-3 py-2 shadow-xl"
                      >
                        <div className="flex items-center -space-x-1 shrink-0">
                          {draggingWidgetObj.subjects.map((s) => (
                            <span
                              key={s.id}
                              className="h-2.5 w-2.5 rounded-full ring-1 ring-[var(--surface-card)]"
                              style={{ backgroundColor: s.color }}
                            />
                          ))}
                        </div>
                        <span className="max-w-[240px] truncate text-xs font-semibold text-[var(--text-primary)]">
                          {draggingWidgetObj.kind === 'group'
                            ? `${draggingWidgetObj.subjects.map((s) => s.name).join(' · ')} (${draggingWidgetObj.subjects.length})`
                            : draggingWidgetObj.subject.name}
                        </span>
                      </div>
                    )}
                  </motion.div>
                ) : (
                  <motion.div
                    key="subjects-tabs"
                    initial={prefersReduced ? false : { opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -3 }}
                    transition={VIEW_TRANSITION}
                    className="space-y-4"
                  >
                    <div
                      role="tablist"
                      aria-label="Subjects"
                      className="flex items-center gap-1.5 overflow-x-auto pb-1.5 border-b border-[var(--border-muted)]"
                    >
                      {gridWidgets.map((widget) => {
                        if (widget.kind === 'single') {
                          return renderSubjectTabButton(widget.subject);
                        }
                        const groupActive = activeTabWidget.key === widget.key;
                        const groupTitle = widget.subjects.map((s) => s.name).join(' · ');
                        const groupChecked = widget.subjects.some((s) => selectedSubjectIds.has(s.id));
                        let groupCompleted = 0;
                        let groupTotal = 0;
                        let groupOverdue = 0;
                        for (const member of widget.subjects) {
                          const st = progressBySubject.get(member.id);
                          if (st) {
                            groupCompleted += st.completedChapters;
                            groupTotal += st.totalChapters;
                            groupOverdue += st.overdueChapters;
                          }
                        }
                        return (
                          <button
                            key={widget.key}
                            type="button"
                            role="tab"
                            aria-selected={groupActive}
                            data-study-tab-group={widget.groupId}
                            onClick={() => setSelectedSubjectTabId(widget.subjects[0].id)}
                            title={`Grouped subjects: ${groupTitle}`}
                            className={`relative inline-flex items-center gap-2 whitespace-nowrap shrink-0 min-h-[38px] rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                              groupActive
                                ? 'text-[var(--text-primary)]'
                                : groupChecked
                                ? 'border border-[var(--accent-primary)]/45 bg-[var(--accent-primary)]/10 text-[var(--text-primary)]'
                                : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]/60 hover:text-[var(--text-primary)]'
                            }`}
                          >
                            {groupActive && (
                              <motion.span
                                layoutId={prefersReduced ? undefined : 'study-selected-subject-pill'}
                                transition={SPRING_CONTROL}
                                className="absolute inset-0 rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] shadow-xs"
                                aria-hidden="true"
                              />
                            )}
                            <span className="relative z-10 inline-flex items-center gap-2">
                              <Columns2 className="h-3.5 w-3.5 text-[var(--accent-primary)] shrink-0" />
                              <span className="flex items-center -space-x-1 shrink-0">
                                {widget.subjects.map((member) => (
                                  <span
                                    key={member.id}
                                    className="h-2.5 w-2.5 rounded-full ring-1 ring-[var(--surface-card)]"
                                    style={{ backgroundColor: member.color }}
                                  />
                                ))}
                              </span>
                              <span>{groupTitle}</span>
                              <span className="tabular-nums text-[11px] text-[var(--text-secondary)]">
                                {groupCompleted}/{groupTotal}
                              </span>
                              {groupOverdue > 0 && (
                                <span className="inline-flex items-center rounded bg-[var(--color-warning-soft)] px-1 py-0.5 text-[10px] font-semibold text-[var(--color-warning-text)]">
                                  {groupOverdue}
                                </span>
                              )}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <AnimatePresence mode="wait" initial={false}>
                      <motion.div
                        key={activeTabWidget.kind === 'group' ? activeTabWidget.key : activeTabSubject.id}
                        initial={prefersReduced ? false : { opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
                        transition={VIEW_TRANSITION}
                        className={activeTabWidget.kind === 'group' ? 'w-full space-y-3' : 'max-w-5xl space-y-2.5'}
                      >
                        {activeTabWidget.kind === 'group' ? (
                          <>
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-muted)] bg-[var(--surface-elevated)]/55 px-3 py-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <Columns2 className="h-3.5 w-3.5 text-[var(--accent-primary)] shrink-0" />
                                <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                                  {activeTabWidget.subjects.map((s) => s.name).join(' · ')}
                                </span>
                                <span className="rounded-md border border-[var(--border-muted)] bg-[var(--surface-card)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)] tabular-nums shrink-0">
                                  {activeTabWidget.subjects.length} merged
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => void handleUngroupSubjects(activeTabWidget.groupId)}
                                className="inline-flex h-7 items-center gap-1 rounded-lg border border-[var(--border-muted)] bg-[var(--surface-card)] px-2.5 text-[11px] font-semibold text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] transition-colors cursor-pointer shrink-0"
                                title="Ungroup into separate subject tabs"
                              >
                                <Ungroup className="h-3 w-3" />
                                Ungroup
                              </button>
                            </div>
                            <div
                              className={
                                activeTabWidget.subjects.length >= 3
                                  ? 'grid gap-4 items-start grid-cols-1 md:grid-cols-2 lg:grid-cols-3'
                                  : 'grid gap-4 items-start grid-cols-1 md:grid-cols-2'
                              }
                            >
                              {activeTabWidget.subjects.map((member) =>
                                renderSubjectCard(member, activeTabWidgetIndex, true, { inGroup: true })
                              )}
                            </div>
                          </>
                        ) : (
                          renderSubjectCard(activeTabSubject, activeTabWidgetIndex, true)
                        )}
                      </motion.div>
                    </AnimatePresence>
                  </motion.div>
                )}
              </AnimatePresence>

              {pointerDragPos && (draggingChapterObj || draggingSubchapterObj) && (
                <div
                  aria-hidden="true"
                  style={{
                    left: pointerDragPos.x + 12,
                    top: pointerDragPos.y + 12,
                  }}
                  className="pointer-events-none fixed z-[90] flex items-center gap-2 rounded-xl border border-[var(--accent-primary)]/60 bg-[var(--surface-card)] px-3 py-1.5 shadow-xl"
                >
                  <GripVertical className="h-3.5 w-3.5 text-[var(--accent-primary)] shrink-0" />
                  <span className="max-w-[240px] truncate text-xs font-semibold text-[var(--text-primary)]">
                    {draggingChapterObj ? draggingChapterObj.title : draggingSubchapterObj?.title}
                  </span>
                </div>
              )}
              </>
            );
          })()}
        </div>
      )}

      {/* SCHEDULE TAB */}
      {activeTab === 'schedule' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'today', label: `Today (${summary.todayChapters})` },
                { id: 'overdue', label: `Overdue (${summary.overdueChapters})` },
                { id: 'upcoming', label: `Upcoming (${summary.upcomingChapters})` },
                { id: 'completed', label: `Completed (${summary.completedChapters})` },
                { id: 'all', label: `All (${summary.totalChapters})` },
              ] as { id: ScheduleFilter; label: string }[]
            ).map((f) => {
              const active = scheduleFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setScheduleFilter(f.id)}
                  className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? f.id === 'overdue'
                        ? 'bg-[var(--color-warning)] text-[var(--color-warning-fg)]'
                        : 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                      : 'border border-[var(--border-muted)] bg-[var(--surface-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>

          {filteredScheduleChapters.length === 0 ? (
            <div className="rounded-2xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-10 text-center">
              <Calendar className="mx-auto h-7 w-7 text-[var(--text-secondary)]" />
              <p className="mt-3 text-sm font-semibold text-[var(--text-primary)]">
                No chapters in "{scheduleFilter}"
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Schedule start/due dates or multi-day study plans by editing any chapter.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredScheduleChapters.map(({ chapter, subject, state }) => (
                <div
                  key={chapter.id}
                  className={`flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 ${
                    state === 'overdue'
                      ? 'border-[var(--color-warning-border)] bg-[var(--color-warning-soft)]'
                      : 'border-[var(--border-muted)] bg-[var(--surface-card)]'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <input
                      type="checkbox"
                      checked={chapter.completed}
                      onChange={() => void toggleChapterCompleted(chapter)}
                      className="mt-0.5 h-4 w-4 rounded border-[var(--input-border)] accent-[var(--color-success)] cursor-pointer shrink-0"
                    />
                    <div className="min-w-0">
                      <p
                        className={`text-sm font-semibold ${
                          chapter.completed
                            ? 'line-through text-[var(--text-secondary)]'
                            : 'text-[var(--text-primary)]'
                        }`}
                      >
                        {chapter.title}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                        {subject && (
                          <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: subject.color }}
                            />
                            {subject.name}
                          </span>
                        )}
                        <span
                          className={
                            state === 'overdue'
                              ? 'font-semibold text-[var(--color-warning-text)]'
                              : state === 'today'
                              ? 'font-semibold text-[var(--accent-primary)]'
                              : 'text-[var(--text-secondary)]'
                          }
                        >
                          · {state === 'overdue' ? 'Overdue · ' : ''}
                          {getChapterDateSummary(chapter)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 ml-7 sm:ml-0">
                    {!chapter.completed && (
                      <button
                        type="button"
                        onClick={() => handleFocusChapter(chapter)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-muted)] bg-[var(--surface-elevated)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-primary)] hover:bg-[var(--accent-primary)] hover:text-[var(--accent-primary-fg)] transition-colors cursor-pointer"
                      >
                        <Play className="h-3 w-3" />
                        Focus
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openEditChapterDrawer(chapter)}
                      className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] cursor-pointer"
                      aria-label={`Edit ${chapter.title}`}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SESSIONS TAB */}
      {activeTab === 'sessions' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Subject Breakdown */}
          <div className="lg:col-span-4 rounded-2xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-4 space-y-3 h-fit">
            <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
              Time by Subject
            </h3>
            {subjectTimeBreakdown.length === 0 ? (
              <p className="text-xs text-[var(--text-secondary)]">No subjects created yet.</p>
            ) : (
              <div className="space-y-3">
                {subjectTimeBreakdown.map(({ subject, totalMs }) => {
                  const pct =
                    summary.totalStudyMs > 0
                      ? Math.round((totalMs / summary.totalStudyMs) * 100)
                      : 0;
                  return (
                    <div key={subject.id} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="truncate font-medium text-[var(--text-primary)] flex items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: subject.color }}
                          />
                          {subject.name}
                        </span>
                        <span className="tabular-nums font-semibold text-[var(--text-secondary)] shrink-0 ml-2">
                          {formatCompactStudyTime(totalMs)}
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[var(--surface-elevated)] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{ width: `${pct}%`, backgroundColor: subject.color }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Recent Study Sessions */}
          <div className="lg:col-span-8 rounded-2xl border border-[var(--border-muted)] bg-[var(--surface-card)] overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--border-muted)] px-4 py-3">
              <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                Session Log ({sessions.length})
              </h3>
            </div>
            {sessions.length === 0 ? (
              <div className="p-10 text-center">
                <Clock className="mx-auto h-7 w-7 text-[var(--text-secondary)]" />
                <p className="mt-3 text-sm font-semibold text-[var(--text-primary)]">
                  No study sessions logged yet
                </p>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Start the focus timer above and click Finish & Log to record your sessions.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[var(--border-muted)] max-h-[480px] overflow-y-auto">
                {sessions.map((session) => {
                  const subj = subjectMap.get(session.subjectId);
                  const ch = session.chapterId ? chapterMap.get(session.chapterId) : null;
                  return (
                    <div
                      key={session.id}
                      className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-[var(--surface-hover)]/35 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: subj?.color || 'var(--accent-primary)' }}
                          />
                          <span className="text-sm font-semibold text-[var(--text-primary)] truncate">
                            {subj?.name || 'Deleted Subject'}
                          </span>
                          {ch && (
                            <span className="text-xs text-[var(--text-secondary)] truncate">
                              · {ch.title}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                          {session.dateKey} ·{' '}
                          <span className="capitalize">{session.mode}</span>
                          {session.note ? ` · ${session.note}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="tabular-nums text-sm font-bold text-[var(--color-success-text)]">
                          {formatCompactStudyTime(session.durationMs)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDelete({
                              kind: 'session',
                              id: session.id,
                              label: `${subj?.name || 'Study'} (${formatCompactStudyTime(session.durationMs)})`,
                            })
                          }
                          className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--color-error-soft)] hover:text-[var(--color-error-text)] cursor-pointer"
                          aria-label="Delete session"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
        </motion.div>
      </AnimatePresence>

      {/* SUBJECT RIGHT DRAWER */}
      <RightDrawer
        open={subjectDrawerOpen}
        onClose={() => setSubjectDrawerOpen(false)}
        title={editingSubject ? 'Edit Subject' : 'New Subject'}
        subtitle="Organize chapters and track study progress."
        widthClass="sm:w-[420px]"
        footer={
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setSubjectDrawerOpen(false)}
              className="rounded-xl border border-[var(--input-border)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="study-subject-drawer-form"
              className="rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] hover:opacity-90 cursor-pointer"
            >
              {editingSubject ? 'Save Changes' : 'Create Subject'}
            </button>
          </div>
        }
      >
        <form id="study-subject-drawer-form" onSubmit={(e) => void handleSaveSubjectForm(e)} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[var(--text-primary)] mb-1">
              {editingSubject ? 'Subject Name' : 'Subject Name(s)'}
            </label>
            <input
              type="text"
              required
              data-autofocus
              value={subjectForm.name}
              onChange={(e) => setSubjectForm((p) => ({ ...p, name: e.target.value }))}
              placeholder={
                editingSubject
                  ? 'e.g., Linear Algebra'
                  : 'e.g., Biology, Chemistry, Physics'
              }
              className="h-10 w-full rounded-xl border border-[var(--input-border)] bg-[var(--app-background)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
            {!editingSubject && (
              <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                Separate multiple subjects with commas to add them at once.
              </p>
            )}
          </div>

          <div className="flex items-center justify-between rounded-xl border border-[var(--border-muted)] bg-[var(--app-background)]/50 px-3 py-2">
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              Importance
            </span>
            <StarRating
              value={subjectForm.importance}
              onChange={(importance) => setSubjectForm((p) => ({ ...p, importance }))}
              ariaLabel="Subject importance rating"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[var(--text-primary)] mb-1">
                Course Code
              </label>
              <input
                type="text"
                value={subjectForm.code}
                onChange={(e) => setSubjectForm((p) => ({ ...p, code: e.target.value }))}
                placeholder="MATH-201"
                className="h-10 w-full rounded-xl border border-[var(--input-border)] bg-[var(--app-background)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--text-primary)] mb-1">
                Target Hours
              </label>
              <input
                type="number"
                inputMode="decimal"
                min={0}
                max={10000}
                step="0.5"
                value={subjectForm.targetHours}
                onChange={(e) => setSubjectForm((p) => ({ ...p, targetHours: e.target.value }))}
                placeholder="20"
                className="h-10 w-full rounded-xl border border-[var(--input-border)] bg-[var(--app-background)] px-3 text-sm tabular-nums text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--text-primary)] mb-1">
              Exam / Target Date
            </label>
            <input
              type="date"
              min="1900-01-01"
              max="9999-12-31"
              value={subjectForm.targetDate}
              onChange={(e) =>
                setSubjectForm((p) => ({
                  ...p,
                  targetDate: e.target.value.replace(/^(\d{4})\d+-/, '$1-'),
                }))
              }
              className="h-10 w-full rounded-xl border border-[var(--input-border)] bg-[var(--app-background)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--text-primary)] mb-1.5">
              Color
            </label>
            <ColorPickerField
              value={subjectForm.color}
              onChange={(hex) => setSubjectForm((p) => ({ ...p, color: hex }))}
              onCommit={(hex) => setSubjectForm((p) => ({ ...p, color: hex }))}
              presets={STUDY_COLORS}
              inlineWithPresets
              ariaLabel="Subject color"
              presetSizeClass="h-7 w-7 rounded-full"
              swatchShapeClass="rounded-full"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--text-primary)] mb-1">
              Description / Notes
            </label>
            <textarea
              rows={3}
              value={subjectForm.description}
              onChange={(e) => setSubjectForm((p) => ({ ...p, description: e.target.value }))}
              placeholder="Syllabus overview, instructor, or exam notes..."
              className="w-full rounded-xl border border-[var(--input-border)] bg-[var(--app-background)] p-3 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
          </div>
        </form>
      </RightDrawer>

      {/* CHAPTER RIGHT DRAWER (Multi-Day Scheduling & Details) */}
      <RightDrawer
        open={chapterDrawerOpen}
        onClose={() => setChapterDrawerOpen(false)}
        title="Edit Chapter"
        subtitle="Set multi-day schedules, estimates, and notes."
        widthClass="sm:w-[440px]"
        footer={
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setChapterDrawerOpen(false)}
              className="rounded-xl border border-[var(--input-border)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="study-chapter-drawer-form"
              className="rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] hover:opacity-90 cursor-pointer"
            >
              Save Chapter
            </button>
          </div>
        }
      >
        <form id="study-chapter-drawer-form" onSubmit={(e) => void handleSaveChapterForm(e)} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[var(--text-primary)] mb-1">
              Chapter Title
            </label>
            <input
              type="text"
              required
              data-autofocus
              value={chapterForm.title}
              onChange={(e) => setChapterForm((p) => ({ ...p, title: e.target.value }))}
              className="h-10 w-full rounded-xl border border-[var(--input-border)] bg-[var(--app-background)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between rounded-xl border border-[var(--border-muted)] bg-[var(--app-background)]/50 px-3 py-2">
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              Importance
            </span>
            <StarRating
              value={chapterForm.importance}
              onChange={(importance) => setChapterForm((p) => ({ ...p, importance }))}
              ariaLabel="Chapter importance rating"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[var(--text-primary)] mb-1">
                Subject
              </label>
              <select
                value={chapterForm.subjectId}
                onChange={(e) => setChapterForm((p) => ({ ...p, subjectId: e.target.value }))}
                className="h-10 w-full rounded-xl border border-[var(--input-border)] bg-[var(--app-background)] px-3 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--text-primary)] mb-1">
                Estimated Minutes
              </label>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={10000}
                step={1}
                value={chapterForm.estimatedMinutes}
                onChange={(e) =>
                  setChapterForm((p) => ({ ...p, estimatedMinutes: e.target.value }))
                }
                placeholder="45"
                className="h-10 w-full rounded-xl border border-[var(--input-border)] bg-[var(--app-background)] px-3 text-sm tabular-nums text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[var(--text-primary)] mb-1">
                Start Date
              </label>
              <input
                type="date"
                min="1900-01-01"
                max="9999-12-31"
                value={chapterForm.startDate}
                onChange={(e) =>
                  setChapterForm((p) => ({
                    ...p,
                    startDate: e.target.value.replace(/^(\d{4})\d+-/, '$1-'),
                  }))
                }
                className="h-10 w-full rounded-xl border border-[var(--input-border)] bg-[var(--app-background)] px-3 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--text-primary)] mb-1">
                Due Date
              </label>
              <input
                type="date"
                min="1900-01-01"
                max="9999-12-31"
                value={chapterForm.dueDate}
                onChange={(e) =>
                  setChapterForm((p) => ({
                    ...p,
                    dueDate: e.target.value.replace(/^(\d{4})\d+-/, '$1-'),
                  }))
                }
                className="h-10 w-full rounded-xl border border-[var(--input-border)] bg-[var(--app-background)] px-3 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
            </div>
          </div>

          {/* Multi-day explicit study dates */}
          <div className="space-y-2 rounded-xl border border-[var(--border-muted)] bg-[var(--surface-elevated)]/50 p-3">
            <label className="block text-xs font-semibold text-[var(--text-primary)]">
              Additional Study Days (Multi-Day Schedule)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="date"
                min="1900-01-01"
                max="9999-12-31"
                value={chapterForm.extraDateInput}
                onChange={(e) =>
                  setChapterForm((p) => ({
                    ...p,
                    extraDateInput: e.target.value.replace(/^(\d{4})\d+-/, '$1-'),
                  }))
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && chapterForm.extraDateInput) {
                    e.preventDefault();
                    handleAddExtraScheduledDate();
                  }
                }}
                className="h-9 flex-1 rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
              <button
                type="button"
                onClick={handleAddExtraScheduledDate}
                disabled={!chapterForm.extraDateInput}
                className="h-9 rounded-lg bg-[var(--color-success)] px-3 text-xs font-semibold text-[var(--color-success-fg)] disabled:opacity-40 cursor-pointer"
              >
                Add Day
              </button>
            </div>
            {chapterForm.scheduledDates.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {chapterForm.scheduledDates.map((dk) => (
                  <span
                    key={dk}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-muted)] bg-[var(--surface-card)] px-2 py-1 text-[11px] font-medium tabular-nums text-[var(--text-primary)]"
                  >
                    {dk}
                    <button
                      type="button"
                      onClick={() =>
                        setChapterForm((p) => ({
                          ...p,
                          scheduledDates: p.scheduledDates.filter((d) => d !== dk),
                        }))
                      }
                      aria-label={`Remove ${dk}`}
                      className="text-[var(--text-secondary)] hover:text-[var(--color-error-text)] cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <label className="flex items-center gap-2.5 text-sm font-medium text-[var(--text-primary)] cursor-pointer">
            <input
              type="checkbox"
              checked={chapterForm.completed}
              onChange={(e) => setChapterForm((p) => ({ ...p, completed: e.target.checked }))}
              className="h-4 w-4 rounded border-[var(--input-border)] accent-[var(--color-success)]"
            />
            Mark chapter as completed
          </label>

          <div>
            <label className="block text-xs font-semibold text-[var(--text-primary)] mb-1">
              Notes
            </label>
            <textarea
              rows={4}
              value={chapterForm.notes}
              onChange={(e) => setChapterForm((p) => ({ ...p, notes: e.target.value }))}
              placeholder="Key concepts, page numbers, formulas, or links..."
              className="w-full rounded-xl border border-[var(--input-border)] bg-[var(--app-background)] p-3 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
          </div>
        </form>
      </RightDrawer>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title={
          confirmDelete?.kind === 'subjects-bulk'
            ? `Delete ${confirmDelete.ids?.length || 1} subject${
                (confirmDelete.ids?.length || 1) === 1 ? '' : 's'
              }?`
            : `Delete ${confirmDelete?.kind}?`
        }
        description={
          confirmDelete?.kind === 'subject' || confirmDelete?.kind === 'subjects-bulk'
            ? `${
                confirmDelete.kind === 'subject'
                  ? `"${confirmDelete.label}"`
                  : confirmDelete.label
              }${
                confirmDelete.extraCount
                  ? ` and ${confirmDelete.extraCount} chapter(s)`
                  : ''
              } will be removed from local storage.`
            : `"${confirmDelete?.label}" will be removed from local storage.`
        }
        confirmLabel="Delete"
        danger
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => {
          if (!confirmDelete) return;
          if (confirmDelete.kind === 'subjects-bulk' && confirmDelete.ids?.length) {
            const idsToDelete = [...confirmDelete.ids];
            setSelectedSubjectIds((prev) => {
              const next = new Set(prev);
              for (const id of idsToDelete) next.delete(id);
              return next;
            });
            void (async () => {
              for (const id of idsToDelete) {
                await onDeleteSubject(id);
              }
              showToast(
                `Deleted ${idsToDelete.length} subject${idsToDelete.length === 1 ? '' : 's'}`
              );
            })();
          } else if (confirmDelete.kind === 'subject') {
            void onDeleteSubject(confirmDelete.id);
          } else if (confirmDelete.kind === 'chapter') {
            void onDeleteChapter(confirmDelete.id);
          } else if (confirmDelete.kind === 'subchapter' && confirmDelete.parentChapterId) {
            void handleDeleteSubchapter(confirmDelete.parentChapterId, confirmDelete.id);
          } else if (confirmDelete.kind === 'session') {
            void onDeleteSession(confirmDelete.id);
          }
          setConfirmDelete(null);
        }}
      />

      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast}
            role="status"
            aria-live="polite"
            initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className="ld-floating-bar fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:bottom-5 right-3 md:right-5 z-50 flex max-w-sm items-center gap-2 rounded-xl border border-[var(--color-success-border)] bg-[var(--surface-elevated)] px-3.5 py-2.5 text-xs font-medium text-[var(--color-success-text)] shadow-lg pointer-events-none"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{toast}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
});
