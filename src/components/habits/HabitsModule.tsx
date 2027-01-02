import React, { useMemo, useState } from 'react';
import {
  Archive,
  Bell,
  BookOpen,
  Calendar as CalendarIcon,
  Check,
  ChevronLeft,
  ChevronRight,
  Compass,
  Droplets,
  Dumbbell,
  Edit3,
  Flame,
  Heart,
  Layers,
  MessageSquare,
  Pause,
  Play,
  Plus,
  Search,
  SkipForward,
  Sparkles,
  Sun,
  Target,
  Trash2,
  TrendingUp,
  Undo2,
  Wallet,
  Zap,
} from 'lucide-react';
import { ColorPickerField } from '../common/ColorPickerField';
import {
  AppSettings,
  HABIT_CATEGORIES,
  HABIT_COLORS,
  HabitFrequency,
  HabitItem,
  HabitLog,
  HabitLogStatus,
  HabitScheduleSnapshot,
  HabitStatus,
  LifeArea,
  LifeGoal,
} from '../../types';
import {
  addDaysToKey,
  buildLogIndex,
  calculateGoalProgress,
  calculateHabitStats,
  formatScheduleLabel,
  getHabitLogId,
  getWeekDateKeys,
  isHabitScheduledOnDate,
  toDateKey,
} from '../../lib/habits';
import { generateId } from '../../lib/db';
import { MotionModal } from '../common/MotionModal';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'motion/react';
import {
  EASE_APPLE,
  VIEW_EXIT_TRANSITION,
  VIEW_TRANSITION,
} from '../../lib/motion';
import { SPRING_MORPH, SPRING_TACTILE, SPRING_WIDGET, TACTILE_TAP } from '../../motion/springs';

type HabitsTab = 'today' | 'weekly' | 'goals' | 'analytics';

interface HabitsModuleProps {
  settings: AppSettings;
  lifeAreas: LifeArea[];
  lifeGoals: LifeGoal[];
  habits: HabitItem[];
  habitLogs: HabitLog[];
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  onSaveLifeArea: (area: LifeArea) => void;
  onDeleteLifeArea: (id: string) => void;
  onSaveLifeGoal: (goal: LifeGoal) => void;
  onDeleteLifeGoal: (id: string) => void;
  onSaveHabit: (habit: HabitItem) => void;
  onDeleteHabit: (id: string) => void;
  onSetHabitLog: (habitId: string, dateKey: string, status: HabitLogStatus | null, note?: string) => void;
}

const HABIT_ICONS: { id: string; label: string; icon: React.ReactNode }[] = [
  { id: 'target', label: 'Target', icon: <Target className="h-4 w-4" /> },
  { id: 'flame', label: 'Streak', icon: <Flame className="h-4 w-4" /> },
  { id: 'dumbbell', label: 'Fitness', icon: <Dumbbell className="h-4 w-4" /> },
  { id: 'book', label: 'Reading', icon: <BookOpen className="h-4 w-4" /> },
  { id: 'droplets', label: 'Hydration', icon: <Droplets className="h-4 w-4" /> },
  { id: 'heart', label: 'Wellness', icon: <Heart className="h-4 w-4" /> },
  { id: 'sun', label: 'Morning', icon: <Sun className="h-4 w-4" /> },
  { id: 'zap', label: 'Energy', icon: <Zap className="h-4 w-4" /> },
  { id: 'wallet', label: 'Finance', icon: <Wallet className="h-4 w-4" /> },
  { id: 'sparkles', label: 'Mindful', icon: <Sparkles className="h-4 w-4" /> },
];

function renderHabitIcon(iconId: string, className = 'h-4 w-4') {
  switch (iconId) {
    case 'flame':
      return <Flame className={className} />;
    case 'dumbbell':
      return <Dumbbell className={className} />;
    case 'book':
      return <BookOpen className={className} />;
    case 'droplets':
      return <Droplets className={className} />;
    case 'heart':
      return <Heart className={className} />;
    case 'sun':
      return <Sun className={className} />;
    case 'zap':
      return <Zap className={className} />;
    case 'wallet':
      return <Wallet className={className} />;
    case 'sparkles':
      return <Sparkles className={className} />;
    default:
      return <Target className={className} />;
  }
}

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const HabitsModule: React.FC<HabitsModuleProps> = React.memo(({
  settings,
  lifeAreas,
  lifeGoals,
  habits,
  habitLogs,
  onUpdateSettings,
  onSaveLifeArea,
  onDeleteLifeArea,
  onSaveLifeGoal,
  onDeleteLifeGoal,
  onSaveHabit,
  onDeleteHabit,
  onSetHabitLog,
}) => {
  const prefersReduced = useReducedMotion();
  const [tab, setTab] = useState<HabitsTab>('today');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'active' | 'paused' | 'archived' | 'all'>('active');
  const [selectedAreaFilter, setSelectedAreaFilter] = useState<string>('all');
  const [weekOffset, setWeekOffset] = useState(0);

  // Vision draft
  const [editingVision, setEditingVision] = useState(false);
  const [visionDraft, setVisionDraft] = useState(settings.lifeVision || '');

  // Modals
  const [habitModalOpen, setHabitModalOpen] = useState(false);
  const [editingHabit, setEditingHabit] = useState<HabitItem | null>(null);
  const [areaModalOpen, setAreaModalOpen] = useState(false);
  const [editingArea, setEditingArea] = useState<LifeArea | null>(null);
  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<LifeGoal | null>(null);
  const [noteModal, setNoteModal] = useState<{ habit: HabitItem; dateKey: string; note: string; status: HabitLogStatus } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{ kind: 'habit' | 'area' | 'goal'; id: string; label: string } | null>(null);

  // Habit form state
  const [hName, setHName] = useState('');
  const [hDesc, setHDesc] = useState('');
  const [hIcon, setHIcon] = useState('target');
  const [hCategory, setHCategory] = useState<string>(HABIT_CATEGORIES[0]);
  const [hColor, setHColor] = useState<string>(HABIT_COLORS[0]);
  const [hFreq, setHFreq] = useState<HabitFrequency>('daily');
  const [hWeekdays, setHWeekdays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [hTargetPerWeek, setHTargetPerWeek] = useState(3);
  const [hPreferredTime, setHPreferredTime] = useState('');
  const [hReminder, setHReminder] = useState(false);
  const [hNotes, setHNotes] = useState('');
  const [hAreaId, setHAreaId] = useState<string>('');
  const [hGoalIds, setHGoalIds] = useState<string[]>([]);

  // Area form state
  const [aName, setAName] = useState('');
  const [aDesc, setADesc] = useState('');
  const [aColor, setAColor] = useState(HABIT_COLORS[0]);

  // Goal form state
  const [gTitle, setGTitle] = useState('');
  const [gDesc, setGDesc] = useState('');
  const [gAreaId, setGAreaId] = useState<string>('');
  const [gTargetDate, setGTargetDate] = useState('');
  const [gStatus, setGStatus] = useState<LifeGoal['status']>('active');

  const today = useMemo(() => new Date(), []);
  const todayKey = useMemo(() => toDateKey(today), [today]);
  const logIndex = useMemo(() => buildLogIndex(habitLogs), [habitLogs]);

  const activeHabits = useMemo(() => habits.filter((h) => h.status === 'active'), [habits]);
  const areaMap = useMemo(() => new Map(lifeAreas.map((a) => [a.id, a])), [lifeAreas]);
  const goalMap = useMemo(() => new Map(lifeGoals.map((g) => [g.id, g])), [lifeGoals]);

  // Precompute stats once per change
  const statsByHabitId = useMemo(() => {
    const map = new Map<string, ReturnType<typeof calculateHabitStats>>();
    for (const h of habits) {
      map.set(h.id, calculateHabitStats(h, logIndex, today, settings.firstDayOfWeek));
    }
    return map;
  }, [habits, logIndex, today, settings.firstDayOfWeek]);

  // Dashboard summary metrics
  const summary = useMemo(() => {
    const scheduledToday = activeHabits.filter((h) => isHabitScheduledOnDate(h, todayKey));
    let completedToday = 0;
    let skippedToday = 0;
    for (const h of scheduledToday) {
      const log = logIndex.get(getHabitLogId(h.id, todayKey));
      if (log?.status === 'completed') completedToday++;
      else if (log?.status === 'skipped') skippedToday++;
    }
    const effectiveToday = Math.max(0, scheduledToday.length - skippedToday);
    const remainingToday = Math.max(0, effectiveToday - completedToday);
    const dailyPercent = effectiveToday > 0 ? Math.round((completedToday / effectiveToday) * 100) : 0;

    let currentBestStreak = 0;
    let longestStreak = 0;
    let rateSum = 0;
    let weeklyDone = 0;
    let weeklyTarget = 0;

    for (const h of activeHabits) {
      const s = statsByHabitId.get(h.id);
      if (!s) continue;
      if (s.currentStreak > currentBestStreak) currentBestStreak = s.currentStreak;
      if (s.bestStreak > longestStreak) longestStreak = s.bestStreak;
      rateSum += s.completionRate30;
      weeklyDone += s.completedThisWeek;
      weeklyTarget += s.targetThisWeek;
    }

    const monthlyConsistency = activeHabits.length > 0 ? Math.round(rateSum / activeHabits.length) : 0;
    const weeklyPercent = weeklyTarget > 0 ? Math.min(100, Math.round((weeklyDone / weeklyTarget) * 100)) : 0;

    return {
      todayTotal: scheduledToday.length,
      completedToday,
      skippedToday,
      remainingToday,
      dailyPercent,
      currentBestStreak,
      longestStreak,
      monthlyConsistency,
      weeklyDone,
      weeklyTarget,
      weeklyPercent,
    };
  }, [activeHabits, logIndex, todayKey, statsByHabitId]);

  const filteredHabits = useMemo(() => {
    const q = search.trim().toLowerCase();
    return habits
      .filter((h) => (statusFilter === 'all' ? true : h.status === statusFilter))
      .filter((h) => (categoryFilter === 'all' ? true : h.category === categoryFilter))
      .filter((h) => (selectedAreaFilter === 'all' ? true : h.areaId === selectedAreaFilter))
      .filter((h) => {
        if (!q) return true;
        return (
          h.name.toLowerCase().includes(q) ||
          h.description.toLowerCase().includes(q) ||
          h.category.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.status !== b.status) {
          const order: Record<HabitStatus, number> = { active: 0, paused: 1, archived: 2 };
          return order[a.status] - order[b.status];
        }
        return (a.preferredTime || '99:99').localeCompare(b.preferredTime || '99:99') || a.name.localeCompare(b.name);
      });
  }, [habits, search, statusFilter, categoryFilter, selectedAreaFilter]);

  // Weekly grid date keys
  const weekRefDate = useMemo(() => {
    const d = new Date(today);
    d.setDate(d.getDate() + weekOffset * 7);
    return d;
  }, [today, weekOffset]);
  const weekKeys = useMemo(
    () => getWeekDateKeys(weekRefDate, settings.firstDayOfWeek),
    [weekRefDate, settings.firstDayOfWeek]
  );

  // 90-day heatmap data
  const heatmapDays = useMemo(() => {
    const days: { dateKey: string; completed: number; skipped: number; scheduled: number; ratio: number }[] = [];
    for (let i = 89; i >= 0; i--) {
      const dk = addDaysToKey(todayKey, -i);
      let completed = 0;
      let skipped = 0;
      let scheduled = 0;
      for (const h of activeHabits) {
        if (isHabitScheduledOnDate(h, dk)) {
          scheduled++;
          const log = logIndex.get(getHabitLogId(h.id, dk));
          if (log?.status === 'completed') completed++;
          else if (log?.status === 'skipped') skipped++;
        }
      }
      const denom = Math.max(0, scheduled - skipped);
      const ratio = denom > 0 ? completed / denom : 0;
      days.push({ dateKey: dk, completed, skipped, scheduled, ratio });
    }
    return days;
  }, [activeHabits, logIndex, todayKey]);

  // Open modal helpers
  const openCreateHabit = (presetGoalId?: string, presetAreaId?: string | null) => {
    setEditingHabit(null);
    setHName('');
    setHDesc('');
    setHIcon('target');
    setHCategory(HABIT_CATEGORIES[0]);
    setHColor(HABIT_COLORS[0]);
    setHFreq('daily');
    setHWeekdays([1, 2, 3, 4, 5]);
    setHTargetPerWeek(3);
    setHPreferredTime('');
    setHReminder(false);
    setHNotes('');
    setHAreaId(presetAreaId || '');
    setHGoalIds(presetGoalId ? [presetGoalId] : []);
    setHabitModalOpen(true);
  };

  const openEditHabit = (h: HabitItem) => {
    setEditingHabit(h);
    setHName(h.name);
    setHDesc(h.description);
    setHIcon(h.icon || 'target');
    setHCategory(h.category || HABIT_CATEGORIES[0]);
    setHColor(h.color || HABIT_COLORS[0]);
    setHFreq(h.frequency);
    setHWeekdays(h.weekdays?.length ? [...h.weekdays] : [1, 2, 3, 4, 5]);
    setHTargetPerWeek(h.targetPerWeek || 3);
    setHPreferredTime(h.preferredTime || '');
    setHReminder(Boolean(h.reminderEnabled));
    setHNotes(h.notes || '');
    setHAreaId(h.areaId || '');
    setHGoalIds([...(h.goalIds || [])]);
    setHabitModalOpen(true);
  };

  const handleSaveHabitSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = hName.trim();
    if (!trimmed) return;
    const nowIso = new Date().toISOString();
    const effectiveFrom = toDateKey(new Date());

    const normalizedWeekdays = hFreq === 'custom' ? (hWeekdays.length ? [...hWeekdays].sort() : [1, 2, 3, 4, 5]) : [];
    const normalizedTarget = hFreq === 'weekly' ? Math.max(1, Math.min(7, hTargetPerWeek)) : 7;

    let scheduleHistory: HabitScheduleSnapshot[];
    if (editingHabit) {
      const existingHistory = editingHabit.scheduleHistory?.length
        ? [...editingHabit.scheduleHistory]
        : [
            {
              effectiveFrom: (editingHabit.createdAt || nowIso).slice(0, 10),
              frequency: editingHabit.frequency,
              weekdays: editingHabit.weekdays,
              targetPerWeek: editingHabit.targetPerWeek,
            },
          ];
      const changed =
        editingHabit.frequency !== hFreq ||
        editingHabit.targetPerWeek !== normalizedTarget ||
        JSON.stringify([...(editingHabit.weekdays || [])].sort()) !== JSON.stringify(normalizedWeekdays);
      if (changed) {
        const filtered = existingHistory.filter((s) => s.effectiveFrom !== effectiveFrom);
        scheduleHistory = [
          ...filtered,
          {
            effectiveFrom,
            frequency: hFreq,
            weekdays: normalizedWeekdays,
            targetPerWeek: normalizedTarget,
          },
        ];
      } else {
        scheduleHistory = existingHistory;
      }
    } else {
      scheduleHistory = [
        {
          effectiveFrom,
          frequency: hFreq,
          weekdays: normalizedWeekdays,
          targetPerWeek: normalizedTarget,
        },
      ];
    }

    const record: HabitItem = {
      id: editingHabit?.id || generateId(),
      name: trimmed,
      description: hDesc.trim(),
      icon: hIcon,
      category: hCategory,
      color: hColor,
      frequency: hFreq,
      weekdays: normalizedWeekdays,
      targetPerWeek: normalizedTarget,
      preferredTime: hPreferredTime,
      reminderEnabled: hReminder,
      notes: hNotes.trim(),
      status: editingHabit?.status || 'active',
      goalIds: hGoalIds,
      areaId: hAreaId || null,
      scheduleHistory,
      createdAt: editingHabit?.createdAt || nowIso,
      updatedAt: nowIso,
      syncVersion: editingHabit?.syncVersion,
      originDeviceId: editingHabit?.originDeviceId,
    };

    onSaveHabit(record);
    setHabitModalOpen(false);
  };

  const openCreateArea = () => {
    setEditingArea(null);
    setAName('');
    setADesc('');
    setAColor(HABIT_COLORS[0]);
    setAreaModalOpen(true);
  };

  const openEditArea = (a: LifeArea) => {
    setEditingArea(a);
    setAName(a.name);
    setADesc(a.description);
    setAColor(a.color || HABIT_COLORS[0]);
    setAreaModalOpen(true);
  };

  const handleSaveAreaSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const name = aName.trim();
    if (!name) return;
    const nowIso = new Date().toISOString();
    onSaveLifeArea({
      id: editingArea?.id || generateId(),
      name,
      description: aDesc.trim(),
      color: aColor,
      icon: editingArea?.icon || 'layers',
      createdAt: editingArea?.createdAt || nowIso,
      updatedAt: nowIso,
      syncVersion: editingArea?.syncVersion,
      originDeviceId: editingArea?.originDeviceId,
    });
    setAreaModalOpen(false);
  };

  const openCreateGoal = (presetAreaId?: string | null) => {
    setEditingGoal(null);
    setGTitle('');
    setGDesc('');
    setGAreaId(presetAreaId || '');
    setGTargetDate('');
    setGStatus('active');
    setGoalModalOpen(true);
  };

  const openEditGoal = (g: LifeGoal) => {
    setEditingGoal(g);
    setGTitle(g.title);
    setGDesc(g.description);
    setGAreaId(g.areaId || '');
    setGTargetDate(g.targetDate || '');
    setGStatus(g.status);
    setGoalModalOpen(true);
  };

  const handleSaveGoalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const title = gTitle.trim();
    if (!title) return;
    const nowIso = new Date().toISOString();
    onSaveLifeGoal({
      id: editingGoal?.id || generateId(),
      title,
      description: gDesc.trim(),
      areaId: gAreaId || null,
      targetDate: gTargetDate,
      status: gStatus,
      createdAt: editingGoal?.createdAt || nowIso,
      updatedAt: nowIso,
      syncVersion: editingGoal?.syncVersion,
      originDeviceId: editingGoal?.originDeviceId,
    });
    setGoalModalOpen(false);
  };

  const toggleHabitStatus = (h: HabitItem, nextStatus: HabitStatus) => {
    onSaveHabit({
      ...h,
      status: nextStatus,
      updatedAt: new Date().toISOString(),
    });
  };

  const cycleWeeklyCell = (habitId: string, dateKey: string) => {
    const existing = logIndex.get(getHabitLogId(habitId, dateKey));
    if (!existing) onSetHabitLog(habitId, dateKey, 'completed');
    else if (existing.status === 'completed') onSetHabitLog(habitId, dateKey, 'skipped', existing.note);
    else onSetHabitLog(habitId, dateKey, null);
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 pb-12">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight text-[var(--text-primary)]">
            Habit Tracker
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Build steady daily routines connected optionally to your Life Vision, Areas, and Goals.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openCreateGoal()}
            className="ld-frosted-control inline-flex min-h-[40px] sm:h-9 items-center gap-1.5 rounded-lg border border-[var(--input-border)] bg-[var(--surface-card)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] cursor-pointer"
          >
            <Compass className="h-3.5 w-3.5 text-[var(--accent-secondary)]" />
            New Goal
          </button>
          <button
            type="button"
            onClick={() => openCreateHabit()}
            className="inline-flex min-h-[40px] sm:h-9 items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3.5 text-xs font-semibold text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Habit
          </button>
        </div>
      </div>

      {/* Summary KPI Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-3.5 space-y-1.5">
          <div className="text-[11px] font-medium text-[var(--text-secondary)]">Today</div>
          <div className="flex items-baseline justify-between gap-1">
            <span className="font-display text-xl font-bold tabular-nums text-[var(--text-primary)]">
              {summary.completedToday}/{summary.todayTotal}
            </span>
            <span className="text-[11px] font-semibold tabular-nums text-[var(--accent-primary)]">
              {summary.dailyPercent}%
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-[var(--app-background)] overflow-hidden">
            <div
              className="h-full rounded-full bg-[var(--accent-primary)] transition-[width,background-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{ width: `${summary.dailyPercent}%` }}
            />
          </div>
        </div>

        <div className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-3.5 space-y-1">
          <div className="text-[11px] font-medium text-[var(--text-secondary)]">Remaining</div>
          <div className="font-display text-xl font-bold tabular-nums text-[var(--text-primary)]">
            {summary.remainingToday}
          </div>
          <div className="text-[10px] text-[var(--text-secondary)]">
            {summary.skippedToday > 0 ? `${summary.skippedToday} skipped today` : 'Due today'}
          </div>
        </div>

        <div className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-3.5 space-y-1">
          <div className="text-[11px] font-medium text-[var(--text-secondary)]">Current Streak</div>
          <div className="flex items-center gap-1.5 font-display text-xl font-bold tabular-nums text-[var(--accent-highlight-text)]">
            <Flame className="h-4 w-4" />
            {summary.currentBestStreak}d
          </div>
          <div className="text-[10px] text-[var(--text-secondary)]">Top active streak</div>
        </div>

        <div className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-3.5 space-y-1">
          <div className="text-[11px] font-medium text-[var(--text-secondary)]">Best Streak</div>
          <div className="font-display text-xl font-bold tabular-nums text-[var(--text-primary)]">
            {summary.longestStreak}d
          </div>
          <div className="text-[10px] text-[var(--text-secondary)]">All-time record</div>
        </div>

        <div className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-3.5 space-y-1.5">
          <div className="text-[11px] font-medium text-[var(--text-secondary)]">This Week</div>
          <div className="flex items-baseline justify-between gap-1">
            <span className="font-display text-xl font-bold tabular-nums text-[var(--text-primary)]">
              {summary.weeklyDone}/{summary.weeklyTarget}
            </span>
            <span className="text-[11px] font-semibold tabular-nums text-[var(--accent-secondary)]">
              {summary.weeklyPercent}%
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-[var(--app-background)] overflow-hidden">
            <div
              className="h-full rounded-full bg-[var(--accent-teal)] dark:bg-[var(--accent-secondary)] transition-[width,background-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{ width: `${summary.weeklyPercent}%` }}
            />
          </div>
        </div>

        <div className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-3.5 space-y-1">
          <div className="text-[11px] font-medium text-[var(--text-secondary)]">30-Day Rate</div>
          <div className="font-display text-xl font-bold tabular-nums text-[var(--accent-secondary)]">
            {summary.monthlyConsistency}%
          </div>
          <div className="text-[10px] text-[var(--text-secondary)]">Consistency</div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-muted)] pb-3">
        <LayoutGroup id="habits-main-tabs">
          <div className="ld-frosted-segmented inline-flex rounded-lg border border-[var(--border-muted)] bg-[var(--surface-card)] p-1 gap-1">
            {(
              [
                { id: 'today' as HabitsTab, label: 'Today', icon: <Check className="h-3.5 w-3.5" /> },
                { id: 'weekly' as HabitsTab, label: 'Weekly Grid', icon: <CalendarIcon className="h-3.5 w-3.5" /> },
                { id: 'goals' as HabitsTab, label: 'Goals & Areas', icon: <Compass className="h-3.5 w-3.5" /> },
                { id: 'analytics' as HabitsTab, label: 'Analytics', icon: <TrendingUp className="h-3.5 w-3.5" /> },
              ]
            ).map((t) => {
              const isActive = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`relative inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    isActive
                      ? 'text-[var(--accent-primary-fg)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="habits-tab-thumb"
                      transition={prefersReduced ? { duration: 0 } : SPRING_MORPH}
                      className="ld-frosted-thumb absolute inset-0 rounded-md bg-[var(--accent-primary)]"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10 inline-flex items-center gap-1.5">
                    {t.icon}
                    {t.label}
                  </span>
                </button>
              );
            })}
          </div>
        </LayoutGroup>

        {(tab === 'today' || tab === 'weekly') && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-[var(--text-secondary)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search habits..."
                className="h-8 w-44 rounded-lg border border-[var(--input-border)] bg-[var(--surface-card)] pl-8 pr-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="h-8 rounded-lg border border-[var(--input-border)] bg-[var(--surface-card)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
            >
              <option value="all">All categories</option>
              {HABIT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            {lifeAreas.length > 0 && (
              <select
                value={selectedAreaFilter}
                onChange={(e) => setSelectedAreaFilter(e.target.value)}
                className="h-8 rounded-lg border border-[var(--input-border)] bg-[var(--surface-card)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
              >
                <option value="all">All life areas</option>
                {lifeAreas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            )}
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              className="h-8 rounded-lg border border-[var(--input-border)] bg-[var(--surface-card)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
            >
              <option value="active">Active</option>
              <option value="paused">Paused</option>
              <option value="archived">Archived</option>
              <option value="all">All statuses</option>
            </select>
          </div>
        )}
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={tab}
          initial={prefersReduced ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0, transition: prefersReduced ? { duration: 0 } : VIEW_TRANSITION }}
          exit={prefersReduced ? { opacity: 1 } : { opacity: 0, y: -4, transition: VIEW_EXIT_TRANSITION }}
        >
      {/* TAB 1: TODAY */}
      {tab === 'today' && (
        <div className="space-y-2.5">
          {filteredHabits.length === 0 ? (
            <div className="ld-frosted-surface rounded-xl border border-dashed border-[var(--border-muted)] bg-[var(--surface-card)] p-10 text-center space-y-3">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--accent-primary)]/15 text-[var(--accent-primary)]">
                <Target className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  {habits.length === 0 ? 'Start your first habit' : 'No habits match your filters'}
                </p>
                <p className="text-xs text-[var(--text-secondary)]">
                  {habits.length === 0
                    ? 'Create a daily, weekly, or custom-day habit. Optionally connect it to Life Areas and Goals.'
                    : 'Adjust your search or status filter to see other habits.'}
                </p>
              </div>
              {habits.length === 0 && (
                <button
                  type="button"
                  onClick={() => openCreateHabit()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-4 text-xs font-semibold text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Create First Habit
                </button>
              )}
            </div>
          ) : (
            <AnimatePresence mode="popLayout" initial={false}>
              {filteredHabits.map((habit) => {
                const scheduled = isHabitScheduledOnDate(habit, todayKey);
                const log = logIndex.get(getHabitLogId(habit.id, todayKey));
                const isDone = log?.status === 'completed';
                const isSkipped = log?.status === 'skipped';
                const stats = statsByHabitId.get(habit.id);
                const area = habit.areaId ? areaMap.get(habit.areaId) : undefined;
                const linkedGoals = (habit.goalIds || []).map((id) => goalMap.get(id)).filter(Boolean) as LifeGoal[];

                return (
                  <motion.div
                    key={habit.id}
                    layout={prefersReduced ? false : 'position'}
                    initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.99 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.97 }}
                    transition={prefersReduced ? { duration: 0 } : SPRING_WIDGET}
                    className={`ld-perf-row ld-frosted-surface rounded-xl border transition-colors p-3.5 flex flex-wrap items-center justify-between gap-3 ${
                      isDone
                        ? 'border-[var(--accent-primary)]/40 bg-[var(--surface-card)]'
                        : 'border-[var(--border-muted)] bg-[var(--surface-card)]'
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      {/* Complete toggle */}
                      <motion.button
                        type="button"
                        whileTap={prefersReduced ? undefined : TACTILE_TAP}
                        transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                        disabled={habit.status !== 'active'}
                      onClick={() =>
                        onSetHabitLog(habit.id, todayKey, isDone ? null : 'completed', log?.note || '')
                      }
                      aria-label={isDone ? `Undo ${habit.name}` : `Complete ${habit.name}`}
                      className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors cursor-pointer disabled:opacity-40 ${
                        isDone
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                          : isSkipped
                          ? 'border-[var(--accent-highlight)]/60 bg-[var(--accent-highlight)]/15 text-[var(--accent-highlight-text)]'
                          : 'border-[var(--input-border)] bg-[var(--app-background)] text-[var(--text-secondary)] hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]'
                      }`}
                    >
                      {isDone ? (
                        <Check className="h-4 w-4" />
                      ) : isSkipped ? (
                        <SkipForward className="h-4 w-4" />
                      ) : (
                        renderHabitIcon(habit.icon, 'h-4 w-4')
                      )}
                    </motion.button>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className="h-2 w-2 rounded-full shrink-0"
                          style={{ backgroundColor: habit.color || 'var(--accent-primary)' }}
                        />
                        <span
                          className={`text-sm font-semibold truncate ${
                            isDone ? 'line-through text-[var(--text-secondary)]' : 'text-[var(--text-primary)]'
                          }`}
                        >
                          {habit.name}
                        </span>
                        {habit.status !== 'active' && (
                          <span className="rounded bg-[var(--surface-elevated)] px-1.5 py-0.5 text-[10px] font-medium capitalize text-[var(--text-secondary)]">
                            {habit.status}
                          </span>
                        )}
                        {!scheduled && habit.status === 'active' && (
                          <span className="rounded bg-[var(--app-background)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]">
                            Rest day
                          </span>
                        )}
                        {isSkipped && (
                          <span className="rounded bg-[var(--accent-highlight)]/15 px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent-highlight-text)]">
                            Skipped
                          </span>
                        )}
                      </div>

                      {habit.description && (
                        <p className="text-xs text-[var(--text-secondary)] line-clamp-1">
                          {habit.description}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--text-secondary)]">
                        <span>{habit.category}</span>
                        <span>· {formatScheduleLabel(habit)}</span>
                        {habit.preferredTime && <span>· {habit.preferredTime}</span>}
                        {habit.reminderEnabled && (
                          <span className="inline-flex items-center gap-1 text-[var(--accent-secondary)]">
                            <Bell className="h-3 w-3" />
                            Reminder
                          </span>
                        )}
                        {area && (
                          <span className="inline-flex items-center gap-1">
                            <span
                              className="h-1.5 w-1.5 rounded-full"
                              style={{ backgroundColor: area.color }}
                            />
                            {area.name}
                          </span>
                        )}
                        {linkedGoals.map((g) => (
                          <span
                            key={g.id}
                            className="inline-flex items-center gap-1 rounded bg-[var(--accent-primary)]/12 px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent-primary)]"
                          >
                            <Compass className="h-2.5 w-2.5" />
                            {g.title}
                          </span>
                        ))}
                        {log?.note && (
                          <span className="italic text-[var(--text-primary)] truncate max-w-[200px]">
                            “{log.note}”
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right metrics + actions */}
                  <div className="flex items-center gap-3 shrink-0">
                    {stats && (
                      <div className="hidden sm:flex items-center gap-3 text-right">
                        <div>
                          <div className="flex items-center justify-end gap-1 text-xs font-semibold tabular-nums text-[var(--accent-highlight-text)]">
                            <Flame className="h-3 w-3" />
                            {stats.currentStreak}d
                          </div>
                          <div className="text-[10px] text-[var(--text-secondary)]">
                            Best {stats.bestStreak}d
                          </div>
                        </div>
                        <div>
                          <div className="text-xs font-semibold tabular-nums text-[var(--accent-secondary)]">
                            {stats.completionRate30}%
                          </div>
                          <div className="text-[10px] text-[var(--text-secondary)]">
                            {stats.completedThisWeek}/{stats.targetThisWeek} wk
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="flex items-center gap-1">
                      {habit.status === 'active' && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              onSetHabitLog(habit.id, todayKey, isSkipped ? null : 'skipped', log?.note || '')
                            }
                            title={isSkipped ? 'Undo skip' : 'Skip today (keeps streak)'}
                            className={`rounded-md p-1.5 cursor-pointer ${
                              isSkipped
                                ? 'bg-[var(--accent-highlight)]/15 text-[var(--accent-highlight-text)]'
                                : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]'
                            }`}
                          >
                            {isSkipped ? <Undo2 className="h-3.5 w-3.5" /> : <SkipForward className="h-3.5 w-3.5" />}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setNoteModal({
                                habit,
                                dateKey: todayKey,
                                note: log?.note || '',
                                status: log?.status || 'completed',
                              })
                            }
                            title="Add completion note"
                            className="rounded-md p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] cursor-pointer"
                          >
                            <MessageSquare className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditHabit(habit)}
                        title="Edit habit"
                        className="rounded-md p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] cursor-pointer"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          toggleHabitStatus(habit, habit.status === 'paused' ? 'active' : 'paused')
                        }
                        title={habit.status === 'paused' ? 'Resume habit' : 'Pause habit'}
                        className="rounded-md p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] cursor-pointer"
                      >
                        {habit.status === 'paused' ? (
                          <Play className="h-3.5 w-3.5" />
                        ) : (
                          <Pause className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          toggleHabitStatus(habit, habit.status === 'archived' ? 'active' : 'archived')
                        }
                        title={habit.status === 'archived' ? 'Restore habit' : 'Archive habit'}
                        className="rounded-md p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] cursor-pointer"
                      >
                        <Archive className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmDelete({ kind: 'habit', id: habit.id, label: habit.name })
                        }
                        title="Delete habit"
                        className="rounded-md p-1.5 text-[var(--text-secondary)] hover:bg-[var(--color-error-soft)] hover:text-[var(--color-error-text)] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          )}
        </div>
      )}

      {/* TAB 2: WEEKLY GRID */}
      {tab === 'weekly' && (
        <div className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] overflow-hidden">
          <div className="flex items-center justify-between border-b border-[var(--border-muted)] px-4 py-3">
            <button
              type="button"
              onClick={() => setWeekOffset((w) => w - 1)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--input-border)] text-[var(--text-primary)] hover:bg-[var(--surface-hover)] cursor-pointer"
              aria-label="Previous week"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <div className="text-center">
              <div className="text-xs font-semibold text-[var(--text-primary)]">
                {weekKeys[0]} — {weekKeys[6]}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)]">
                Click any day cell to cycle: Completed → Skipped → Clear
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              {weekOffset !== 0 && (
                <button
                  type="button"
                  onClick={() => setWeekOffset(0)}
                  className="rounded-lg border border-[var(--input-border)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] cursor-pointer"
                >
                  Today
                </button>
              )}
              <button
                type="button"
                onClick={() => setWeekOffset((w) => w + 1)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--input-border)] text-[var(--text-primary)] hover:bg-[var(--surface-hover)] cursor-pointer"
                aria-label="Next week"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--border-muted)] bg-[var(--app-background)]/60">
                  <th className="py-2.5 px-4 text-left font-semibold text-[var(--text-secondary)]">
                    Habit
                  </th>
                  {weekKeys.map((dk) => {
                    const d = new Date(`${dk}T12:00:00`);
                    const isToday = dk === todayKey;
                    return (
                      <th
                        key={dk}
                        className={`py-2.5 px-2 text-center font-medium ${
                          isToday ? 'text-[var(--accent-primary)] font-bold' : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        <div>{WEEKDAY_SHORT[d.getDay()]}</div>
                        <div className="font-mono text-[11px] tabular-nums">{d.getDate()}</div>
                      </th>
                    );
                  })}
                  <th className="py-2.5 px-3 text-right font-semibold text-[var(--text-secondary)]">
                    Rate
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-muted)]">
                {filteredHabits.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="p-8 text-center text-[var(--text-secondary)]">
                      No habits to display in the weekly grid.
                    </td>
                  </tr>
                ) : (
                  filteredHabits.map((habit) => {
                    const stats = statsByHabitId.get(habit.id);
                    return (
                      <tr key={habit.id} className="hover:bg-[var(--surface-hover)]/40">
                        <td className="py-2.5 px-4">
                          <div className="flex items-center gap-2 min-w-[160px]">
                            <span
                              className="h-2.5 w-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: habit.color }}
                            />
                            <span className="font-medium text-[var(--text-primary)] truncate">
                              {habit.name}
                            </span>
                          </div>
                        </td>
                        {weekKeys.map((dk) => {
                          const log = logIndex.get(getHabitLogId(habit.id, dk));
                          const scheduled = isHabitScheduledOnDate(habit, dk);
                          const isDone = log?.status === 'completed';
                          const isSkipped = log?.status === 'skipped';
                          return (
                            <td key={dk} className="py-2 px-1 text-center">
                              <button
                                type="button"
                                onClick={() => cycleWeeklyCell(habit.id, dk)}
                                title={`${habit.name} (${dk}): ${log?.status || (scheduled ? 'pending' : 'rest day')}`}
                                className={`mx-auto flex h-8 w-8 items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                                  isDone
                                    ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                                    : isSkipped
                                    ? 'border-[var(--accent-highlight)]/60 bg-[var(--accent-highlight)]/15 text-[var(--accent-highlight-text)]'
                                    : scheduled
                                    ? 'border-[var(--input-border)] bg-[var(--app-background)] hover:border-[var(--accent-primary)]'
                                    : 'border-dashed border-[var(--border-muted)] opacity-45 hover:opacity-100'
                                }`}
                              >
                                {isDone ? (
                                  <Check className="h-3.5 w-3.5" />
                                ) : isSkipped ? (
                                  <SkipForward className="h-3.5 w-3.5" />
                                ) : null}
                              </button>
                            </td>
                          );
                        })}
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[var(--accent-secondary)]">
                          {stats?.completionRate30 ?? 0}%
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: GOALS & AREAS (Optional Goal-First Flow) */}
      {tab === 'goals' && (
        <div className="space-y-5">
          {/* Life Vision */}
          <section className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[var(--accent-highlight)]" />
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  Life Vision (Optional)
                </h2>
              </div>
              {!editingVision && (
                <button
                  type="button"
                  onClick={() => {
                    setVisionDraft(settings.lifeVision || '');
                    setEditingVision(true);
                  }}
                  className="text-xs font-medium text-[var(--accent-primary)] hover:underline cursor-pointer"
                >
                  {settings.lifeVision ? 'Edit Vision' : '+ Write Vision'}
                </button>
              )}
            </div>
            {editingVision ? (
              <div className="space-y-2.5">
                <textarea
                  rows={3}
                  value={visionDraft}
                  onChange={(e) => setVisionDraft(e.target.value)}
                  placeholder="Describe the person you want to become and what matters most this year..."
                  className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] p-3 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingVision(false)}
                    className="rounded-lg border border-[var(--input-border)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateSettings({ lifeVision: visionDraft.trim() });
                      setEditingVision(false);
                    }}
                    className="rounded-lg bg-[var(--accent-primary)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] cursor-pointer"
                  >
                    Save Vision
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                {settings.lifeVision
                  ? settings.lifeVision
                  : 'No Life Vision set yet. You can optionally capture your long-term direction here and connect Life Areas, Goals, and Habits beneath it.'}
              </p>
            )}
          </section>

          {/* Life Areas */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-[var(--accent-secondary)]" />
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  Life Areas ({lifeAreas.length})
                </h2>
              </div>
              <button
                type="button"
                onClick={openCreateArea}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--input-border)] bg-[var(--surface-card)] px-2.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Area
              </button>
            </div>
            {lifeAreas.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[var(--border-muted)] bg-[var(--surface-card)] p-5 text-xs text-[var(--text-secondary)]">
                Create Life Areas like Health, Career, Finance, or Learning to organize your goals and habits.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {lifeAreas.map((area) => {
                  const areaGoalsCount = lifeGoals.filter((g) => g.areaId === area.id).length;
                  const areaHabitsCount = habits.filter((h) => h.areaId === area.id && h.status !== 'archived').length;
                  return (
                    <div
                      key={area.id}
                      className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-4 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="h-3 w-3 rounded-full shrink-0"
                              style={{ backgroundColor: area.color }}
                            />
                            <span className="text-sm font-semibold text-[var(--text-primary)] truncate">
                              {area.name}
                            </span>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditArea(area)}
                              className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] cursor-pointer"
                            >
                              <Edit3 className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmDelete({ kind: 'area', id: area.id, label: area.name })
                              }
                              className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--color-error-soft)] hover:text-[var(--color-error-text)] cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                        {area.description && (
                          <p className="text-xs text-[var(--text-secondary)] line-clamp-2">
                            {area.description}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)] pt-2 border-t border-[var(--border-muted)]">
                        <span>
                          {areaGoalsCount} goal{areaGoalsCount === 1 ? '' : 's'} · {areaHabitsCount} habit
                          {areaHabitsCount === 1 ? '' : 's'}
                        </span>
                        <button
                          type="button"
                          onClick={() => openCreateGoal(area.id)}
                          className="font-medium text-[var(--accent-primary)] hover:underline cursor-pointer"
                        >
                          + Goal
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Goals */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Compass className="h-4 w-4 text-[var(--accent-primary)]" />
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  Goals ({lifeGoals.length})
                </h2>
              </div>
              <button
                type="button"
                onClick={() => openCreateGoal()}
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-[var(--accent-primary)] px-3 text-xs font-semibold text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Goal
              </button>
            </div>
            {lifeGoals.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[var(--border-muted)] bg-[var(--surface-card)] p-5 text-xs text-[var(--text-secondary)]">
                Add measurable goals and link habits to track how your daily routines build real progress.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {lifeGoals.map((goal) => {
                  const progress = calculateGoalProgress(
                    goal,
                    habits,
                    logIndex,
                    today,
                    settings.firstDayOfWeek
                  );
                  const area = goal.areaId ? areaMap.get(goal.areaId) : undefined;
                  const linkedHabits = habits.filter(
                    (h) => h.status !== 'archived' && h.goalIds.includes(goal.id)
                  );
                  return (
                    <div
                      key={goal.id}
                      className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                              {goal.title}
                            </h3>
                            <span className="rounded bg-[var(--app-background)] px-1.5 py-0.5 text-[10px] capitalize text-[var(--text-secondary)]">
                              {goal.status}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-secondary)]">
                            {area && <span>{area.name}</span>}
                            {goal.targetDate && <span>· Target {goal.targetDate}</span>}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditGoal(goal)}
                            className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] cursor-pointer"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDelete({ kind: 'goal', id: goal.id, label: goal.title })
                            }
                            className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--color-error-soft)] hover:text-[var(--color-error-text)] cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {goal.description && (
                        <p className="text-xs text-[var(--text-secondary)]">{goal.description}</p>
                      )}

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-[var(--text-secondary)]">
                            Habit consistency (30d · {progress.linkedCount} linked)
                          </span>
                          <span className="font-semibold tabular-nums text-[var(--accent-primary)]">
                            {progress.percent}%
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-[var(--app-background)] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[var(--accent-primary)] transition-[width,background-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                            style={{ width: `${progress.percent}%` }}
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-muted)]">
                        <div className="flex flex-wrap gap-1.5">
                          {linkedHabits.map((h) => (
                            <span
                              key={h.id}
                              className="inline-flex items-center gap-1 rounded bg-[var(--app-background)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-primary)]"
                            >
                              <span
                                className="h-1.5 w-1.5 rounded-full"
                                style={{ backgroundColor: h.color }}
                              />
                              {h.name}
                            </span>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={() => openCreateHabit(goal.id, goal.areaId)}
                          className="text-[11px] font-medium text-[var(--accent-primary)] hover:underline cursor-pointer"
                        >
                          + Link Habit
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 4: ANALYTICS & HEATMAP */}
      {tab === 'analytics' && (
        <div className="space-y-5">
          {/* 90-day Heatmap */}
          <section className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  90-Day Consistency Calendar
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Daily completion ratio across your active habits (skipped days are excluded fairly).
                </p>
              </div>
              <div className="flex items-center gap-2 text-[10px] text-[var(--text-secondary)]">
                <span>Less</span>
                <span className="h-3 w-3 rounded-sm bg-[var(--app-background)] border border-[var(--border-muted)]" />
                <span className="h-3 w-3 rounded-sm bg-[var(--accent-teal)]/35 dark:bg-[var(--accent-secondary)]/35" />
                <span className="h-3 w-3 rounded-sm bg-[var(--accent-primary)]/65" />
                <span className="h-3 w-3 rounded-sm bg-[var(--accent-primary)]" />
                <span>More</span>
              </div>
            </div>

            <div className="grid grid-cols-15 sm:grid-cols-18 md:grid-cols-30 gap-1.5">
              {heatmapDays.map((day) => {
                let bg = 'bg-[var(--app-background)] border border-[var(--border-muted)]';
                if (day.completed > 0) {
                  if (day.ratio >= 0.99) bg = 'bg-[var(--accent-primary)]';
                  else if (day.ratio >= 0.5) bg = 'bg-[var(--accent-primary)]/65';
                  else bg = 'bg-[var(--accent-teal)]/40 dark:bg-[var(--accent-secondary)]/40';
                } else if (day.skipped > 0) {
                  bg = 'bg-[var(--accent-highlight)]/35';
                }
                return (
                  <div
                    key={day.dateKey}
                    title={`${day.dateKey}: ${day.completed}/${day.scheduled} completed${day.skipped ? ` (${day.skipped} skipped)` : ''}`}
                    className={`aspect-square rounded-sm transition-transform hover:scale-110 ${bg}`}
                  />
                );
              })}
            </div>
          </section>

          {/* Per-Habit Breakdown Table */}
          <section className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] overflow-hidden">
            <div className="border-b border-[var(--border-muted)] px-5 py-3.5">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Habit Performance Breakdown
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[580px] text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-muted)] bg-[var(--app-background)]/60 text-left text-[var(--text-secondary)]">
                    <th className="py-2.5 px-4 font-semibold">Habit</th>
                    <th className="py-2.5 px-3 font-semibold">Schedule</th>
                    <th className="py-2.5 px-3 text-right font-semibold">Current</th>
                    <th className="py-2.5 px-3 text-right font-semibold">Best</th>
                    <th className="py-2.5 px-3 text-right font-semibold">This Week</th>
                    <th className="py-2.5 px-4 text-right font-semibold">30-Day Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-muted)]">
                  {habits.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-[var(--text-secondary)]">
                        Add habits to see streak and consistency analytics.
                      </td>
                    </tr>
                  ) : (
                    habits.map((h) => {
                      const s = statsByHabitId.get(h.id);
                      return (
                        <tr key={h.id}>
                          <td className="py-2.5 px-4 font-medium text-[var(--text-primary)]">
                            <span className="inline-flex items-center gap-2">
                              <span
                                className="h-2 w-2 rounded-full"
                                style={{ backgroundColor: h.color }}
                              />
                              {h.name}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-[var(--text-secondary)]">
                            {formatScheduleLabel(h)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--accent-highlight-text)] font-semibold">
                            {s?.currentStreak ?? 0}d
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--text-primary)]">
                            {s?.bestStreak ?? 0}d
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--text-secondary)]">
                            {s ? `${s.completedThisWeek}/${s.targetThisWeek}` : '0/0'}
                          </td>
                          <td className="py-2.5 px-4 text-right">
                            <div className="inline-flex items-center gap-2">
                              <div className="h-1.5 w-16 rounded-full bg-[var(--app-background)] overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-[var(--accent-teal)] dark:bg-[var(--accent-secondary)]"
                                  style={{ width: `${s?.completionRate30 ?? 0}%` }}
                                />
                              </div>
                              <span className="w-9 text-right font-mono tabular-nums font-semibold text-[var(--accent-secondary)]">
                                {s?.completionRate30 ?? 0}%
                              </span>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
        </motion.div>
      </AnimatePresence>

      {/* HABIT CREATE / EDIT MODAL */}
      <MotionModal
        open={habitModalOpen}
        onClose={() => setHabitModalOpen(false)}
        maxWidthClass="sm:max-w-lg"
        ariaLabel={editingHabit ? 'Edit habit' : 'Create habit'}
      >
        <form onSubmit={handleSaveHabitSubmit} className="space-y-4">
          <h3 className="text-base font-semibold text-[var(--text-primary)]">
            {editingHabit ? 'Edit Habit' : 'New Habit'}
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
                Habit Name *
              </label>
              <input
                type="text"
                required
                value={hName}
                onChange={(e) => setHName(e.target.value)}
                placeholder="e.g., Morning walk, Read 20 pages..."
                className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
                Description
              </label>
              <input
                type="text"
                value={hDesc}
                onChange={(e) => setHDesc(e.target.value)}
                placeholder="Optional short cue or detail"
                className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
                Category
              </label>
              <select
                value={hCategory}
                onChange={(e) => setHCategory(e.target.value)}
                className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
              >
                {HABIT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
                Frequency
              </label>
              <select
                value={hFreq}
                onChange={(e) => setHFreq(e.target.value as HabitFrequency)}
                className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
              >
                <option value="daily">Daily</option>
                <option value="weekly">Weekly target</option>
                <option value="custom">Custom weekdays</option>
              </select>
            </div>

            {hFreq === 'weekly' && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
                  Times per week
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  step={1}
                  min={1}
                  max={7}
                  value={hTargetPerWeek}
                  onChange={(e) => {
                    const raw = e.target.value;
                    if (raw === '') {
                      setHTargetPerWeek(1);
                      return;
                    }
                    const n = Math.round(Number(raw));
                    if (Number.isFinite(n)) {
                      setHTargetPerWeek(Math.max(1, Math.min(7, n)));
                    }
                  }}
                  className="w-24 rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-1.5 text-xs font-mono text-[var(--text-primary)]"
                />
              </div>
            )}

            {hFreq === 'custom' && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[var(--text-strong)] mb-1.5">
                  Scheduled Days
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {WEEKDAY_SHORT.map((label, idx) => {
                    const active = hWeekdays.includes(idx);
                    return (
                      <button
                        key={label}
                        type="button"
                        onClick={() =>
                          setHWeekdays((prev) =>
                            prev.includes(idx) ? prev.filter((d) => d !== idx) : [...prev, idx]
                          )
                        }
                        className={`rounded-md px-2.5 py-1 text-xs font-medium border cursor-pointer ${
                          active
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                            : 'border-[var(--input-border)] bg-[var(--app-background)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
                Preferred Time
              </label>
              <input
                type="time"
                value={hPreferredTime}
                onChange={(e) => setHPreferredTime(e.target.value)}
                className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
              />
            </div>

            <div className="flex items-end pb-1">
              <label className="inline-flex items-center gap-2 text-xs text-[var(--text-primary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={hReminder}
                  onChange={(e) => setHReminder(e.target.checked)}
                  className="rounded border-[var(--input-border)] accent-[var(--accent-primary)]"
                />
                Enable reminder while app is open
              </label>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[var(--text-strong)] mb-1.5">
                Icon & Color
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex flex-wrap gap-1">
                  {HABIT_ICONS.map((ic) => (
                    <button
                      key={ic.id}
                      type="button"
                      onClick={() => setHIcon(ic.id)}
                      title={ic.label}
                      className={`flex h-8 w-8 items-center justify-center rounded-lg border cursor-pointer ${
                        hIcon === ic.id
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/15 text-[var(--accent-primary)]'
                          : 'border-[var(--input-border)] bg-[var(--app-background)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {ic.icon}
                    </button>
                  ))}
                </div>
                <ColorPickerField
                  value={hColor}
                  onChange={setHColor}
                  onCommit={setHColor}
                  presets={HABIT_COLORS}
                  inlineWithPresets
                  ariaLabel="Habit color"
                  presetSizeClass="h-6 w-6 rounded-full"
                  swatchShapeClass="rounded-full"
                  className="pl-1"
                />
              </div>
            </div>

            {lifeAreas.length > 0 && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
                  Life Area (optional)
                </label>
                <select
                  value={hAreaId}
                  onChange={(e) => setHAreaId(e.target.value)}
                  className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
                >
                  <option value="">None</option>
                  {lifeAreas.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {lifeGoals.length > 0 && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[var(--text-strong)] mb-1.5">
                  Link to Goals (optional)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {lifeGoals.map((g) => {
                    const selected = hGoalIds.includes(g.id);
                    return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() =>
                          setHGoalIds((prev) =>
                            prev.includes(g.id) ? prev.filter((id) => id !== g.id) : [...prev, g.id]
                          )
                        }
                        className={`rounded-md border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                          selected
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/15 text-[var(--accent-primary)]'
                            : 'border-[var(--input-border)] bg-[var(--app-background)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {g.title}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
                Notes
              </label>
              <textarea
                rows={2}
                value={hNotes}
                onChange={(e) => setHNotes(e.target.value)}
                placeholder="Optional cues, triggers, or reflection notes..."
                className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setHabitModalOpen(false)}
              className="rounded-lg border border-[var(--input-border)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] cursor-pointer"
            >
              {editingHabit ? 'Save Changes' : 'Create Habit'}
            </button>
          </div>
        </form>
      </MotionModal>

      {/* COMPLETION NOTE MODAL */}
      <MotionModal
        open={Boolean(noteModal)}
        onClose={() => setNoteModal(null)}
        maxWidthClass="sm:max-w-sm"
        ariaLabel="Completion note"
      >
        {noteModal && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onSetHabitLog(noteModal.habit.id, noteModal.dateKey, noteModal.status, noteModal.note.trim());
              setNoteModal(null);
            }}
            className="space-y-4"
          >
            <div>
              <h3 className="text-base font-semibold text-[var(--text-primary)]">
                Log Note — {noteModal.habit.name}
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">{noteModal.dateKey}</p>
            </div>
            <div className="flex gap-2">
              {(['completed', 'skipped'] as HabitLogStatus[]).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setNoteModal({ ...noteModal, status: st })}
                  className={`flex-1 rounded-lg border px-3 py-1.5 text-xs font-medium capitalize cursor-pointer ${
                    noteModal.status === st
                      ? st === 'completed'
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                        : 'border-[var(--accent-highlight)] bg-[var(--accent-highlight)]/18 text-[var(--accent-highlight-text)]'
                      : 'border-[var(--input-border)] text-[var(--text-secondary)]'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
            <textarea
              rows={3}
              value={noteModal.note}
              onChange={(e) => setNoteModal({ ...noteModal, note: e.target.value })}
              placeholder="How did it go today?"
              className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] p-3 text-xs text-[var(--text-primary)]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNoteModal(null)}
                className="rounded-lg border border-[var(--input-border)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-4 py-1.5 text-xs font-semibold text-[var(--accent-primary-fg)] cursor-pointer"
              >
                Save Log
              </button>
            </div>
          </form>
        )}
      </MotionModal>

      {/* LIFE AREA MODAL */}
      <MotionModal
        open={areaModalOpen}
        onClose={() => setAreaModalOpen(false)}
        maxWidthClass="sm:max-w-sm"
        ariaLabel={editingArea ? 'Edit life area' : 'Create life area'}
      >
        <form onSubmit={handleSaveAreaSubmit} className="space-y-4">
          <h3 className="text-base font-semibold text-[var(--text-primary)]">
            {editingArea ? 'Edit Life Area' : 'New Life Area'}
          </h3>
          <div>
            <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
              Area Name *
            </label>
            <input
              type="text"
              required
              value={aName}
              onChange={(e) => setAName(e.target.value)}
              placeholder="e.g., Health, Career, Finance"
              className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
              Description
            </label>
            <input
              type="text"
              value={aDesc}
              onChange={(e) => setADesc(e.target.value)}
              placeholder="Optional focus description"
              className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
            />
          </div>
          <ColorPickerField
            value={aColor}
            onChange={setAColor}
            onCommit={setAColor}
            presets={HABIT_COLORS}
            inlineWithPresets
            ariaLabel="Life area color"
            presetSizeClass="h-6 w-6 rounded-full"
            swatchShapeClass="rounded-full"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAreaModalOpen(false)}
              className="rounded-lg border border-[var(--input-border)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] cursor-pointer"
            >
              Save Area
            </button>
          </div>
        </form>
      </MotionModal>

      {/* GOAL MODAL */}
      <MotionModal
        open={goalModalOpen}
        onClose={() => setGoalModalOpen(false)}
        maxWidthClass="sm:max-w-md"
        ariaLabel={editingGoal ? 'Edit goal' : 'Create goal'}
      >
        <form onSubmit={handleSaveGoalSubmit} className="space-y-4">
          <h3 className="text-base font-semibold text-[var(--text-primary)]">
            {editingGoal ? 'Edit Goal' : 'New Goal'}
          </h3>
          <div>
            <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
              Goal Title *
            </label>
            <input
              type="text"
              required
              value={gTitle}
              onChange={(e) => setGTitle(e.target.value)}
              placeholder="e.g., Run my first 5K"
              className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
              Description
            </label>
            <textarea
              rows={2}
              value={gDesc}
              onChange={(e) => setGDesc(e.target.value)}
              placeholder="Why does this goal matter?"
              className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
                Life Area
              </label>
              <select
                value={gAreaId}
                onChange={(e) => setGAreaId(e.target.value)}
                className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
              >
                <option value="">None</option>
                {lifeAreas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
                Target Date
              </label>
              <input
                type="date"
                min="1900-01-01"
                max="9999-12-31"
                value={gTargetDate}
                onChange={(e) => setGTargetDate(e.target.value.replace(/^(\d{4})\d+-/, '$1-'))}
                className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-strong)] mb-1">
              Status
            </label>
            <select
              value={gStatus}
              onChange={(e) => setGStatus(e.target.value as LifeGoal['status'])}
              className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
            >
              <option value="active">Active</option>
              <option value="paused">Paused</option>
              <option value="completed">Completed</option>
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setGoalModalOpen(false)}
              className="rounded-lg border border-[var(--input-border)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] cursor-pointer"
            >
              Save Goal
            </button>
          </div>
        </form>
      </MotionModal>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title={`Delete ${confirmDelete?.kind || 'item'}?`}
        description={`"${confirmDelete?.label || ''}" will be permanently removed from this device and synced as a deletion to paired devices.`}
        confirmLabel="Delete"
        danger
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => {
          if (!confirmDelete) return;
          if (confirmDelete.kind === 'habit') onDeleteHabit(confirmDelete.id);
          else if (confirmDelete.kind === 'area') onDeleteLifeArea(confirmDelete.id);
          else onDeleteLifeGoal(confirmDelete.id);
          setConfirmDelete(null);
        }}
      />
    </div>
  );
});
