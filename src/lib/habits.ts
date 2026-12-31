import { HabitItem, HabitLog, HabitScheduleSnapshot, LifeGoal } from '../types';

export function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function fromDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y || 2026, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

export function addDaysToKey(dateKey: string, days: number): string {
  const d = fromDateKey(dateKey);
  d.setDate(d.getDate() + days);
  return toDateKey(d);
}

export function getHabitLogId(habitId: string, dateKey: string): string {
  return `${habitId}:${dateKey}`;
}

export function getScheduleForDate(
  habit: HabitItem,
  dateKey: string
): HabitScheduleSnapshot {
  const history = habit.scheduleHistory;
  if (Array.isArray(history) && history.length > 0) {
    const sorted = [...history].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
    let chosen = sorted[0];
    for (const snap of sorted) {
      if (snap.effectiveFrom <= dateKey) chosen = snap;
      else break;
    }
    return chosen;
  }
  return {
    effectiveFrom: (habit.createdAt || '').slice(0, 10) || dateKey,
    frequency: habit.frequency,
    weekdays: habit.weekdays,
    targetPerWeek: habit.targetPerWeek,
  };
}

export function isHabitScheduledOnDate(habit: HabitItem, dateKey: string): boolean {
  const createdKey = (habit.createdAt || '').slice(0, 10);
  if (createdKey && dateKey < createdKey) {
    return false;
  }
  const snap = getScheduleForDate(habit, dateKey);
  if (snap.frequency === 'daily') return true;
  if (snap.frequency === 'weekly') return true; // flexible weekly target can be done any day
  const dow = fromDateKey(dateKey).getDay();
  return snap.weekdays.length === 0 ? true : snap.weekdays.includes(dow);
}

export function buildLogIndex(logs: HabitLog[]): Map<string, HabitLog> {
  const map = new Map<string, HabitLog>();
  for (const log of logs) {
    const key = getHabitLogId(log.habitId, log.dateKey);
    const existing = map.get(key);
    if (!existing || (log.updatedAt || '') >= (existing.updatedAt || '')) {
      map.set(key, log);
    }
  }
  return map;
}

export interface HabitStreakStats {
  currentStreak: number;
  bestStreak: number;
  completedLast30: number;
  scheduledLast30: number;
  completionRate30: number;
  completedThisWeek: number;
  targetThisWeek: number;
  totalCompleted: number;
}

export function getStartOfWeekKey(date: Date, firstDayOfWeek: 0 | 1): string {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0, 0);
  const diff = (d.getDay() - firstDayOfWeek + 7) % 7;
  d.setDate(d.getDate() - diff);
  return toDateKey(d);
}

export function getWeekDateKeys(refDate: Date, firstDayOfWeek: 0 | 1): string[] {
  const start = getStartOfWeekKey(refDate, firstDayOfWeek);
  return Array.from({ length: 7 }, (_, i) => addDaysToKey(start, i));
}

export function calculateHabitStats(
  habit: HabitItem,
  logIndex: Map<string, HabitLog>,
  today: Date = new Date(),
  firstDayOfWeek: 0 | 1 = 0
): HabitStreakStats {
  const todayKey = toDateKey(today);
  const createdKey = (habit.createdAt || '').slice(0, 10) || todayKey;

  // Gather all dates from createdKey up to todayKey (capped to 366 days for fast CPU)
  const earliestAllowed = addDaysToKey(todayKey, -365);
  const startKey = createdKey > earliestAllowed ? createdKey : earliestAllowed;

  let currentStreak = 0;
  let bestStreak = 0;
  let running = 0;
  let totalCompleted = 0;

  // Forward pass for best streak
  for (let dk = startKey; dk <= todayKey; dk = addDaysToKey(dk, 1)) {
    const log = logIndex.get(getHabitLogId(habit.id, dk));
    const scheduled = isHabitScheduledOnDate(habit, dk);
    if (log?.status === 'completed') {
      running++;
      totalCompleted++;
      if (running > bestStreak) bestStreak = running;
    } else if (log?.status === 'skipped') {
      // Skipped days preserve streak without incrementing
      continue;
    } else if (scheduled && dk !== todayKey) {
      running = 0;
    }
  }

  // Backward pass for current streak (uncompleted today doesn't break yesterday's streak)
  for (let dk = todayKey; dk >= startKey; dk = addDaysToKey(dk, -1)) {
    const log = logIndex.get(getHabitLogId(habit.id, dk));
    const scheduled = isHabitScheduledOnDate(habit, dk);
    if (log?.status === 'completed') {
      currentStreak++;
    } else if (log?.status === 'skipped') {
      continue;
    } else if (dk === todayKey) {
      // Today still in progress
      continue;
    } else if (scheduled) {
      break;
    }
  }

  // 30-day completion rate
  let completedLast30 = 0;
  let scheduledLast30 = 0;
  for (let i = 0; i < 30; i++) {
    const dk = addDaysToKey(todayKey, -i);
    if (dk < createdKey) break;
    const log = logIndex.get(getHabitLogId(habit.id, dk));
    if (log?.status === 'skipped') continue;
    const scheduled = isHabitScheduledOnDate(habit, dk);
    if (scheduled) {
      scheduledLast30++;
      if (log?.status === 'completed') completedLast30++;
    }
  }
  const completionRate30 =
    scheduledLast30 > 0 ? Math.round((completedLast30 / scheduledLast30) * 100) : 0;

  // This week progress
  const weekKeys = getWeekDateKeys(today, firstDayOfWeek);
  let completedThisWeek = 0;
  let scheduledThisWeek = 0;
  for (const dk of weekKeys) {
    const log = logIndex.get(getHabitLogId(habit.id, dk));
    if (log?.status === 'completed') completedThisWeek++;
    if (habit.frequency !== 'weekly' && isHabitScheduledOnDate(habit, dk)) {
      scheduledThisWeek++;
    }
  }
  const targetThisWeek =
    habit.frequency === 'weekly'
      ? Math.max(1, habit.targetPerWeek || 1)
      : Math.max(1, scheduledThisWeek || 7);

  return {
    currentStreak,
    bestStreak,
    completedLast30,
    scheduledLast30,
    completionRate30,
    completedThisWeek,
    targetThisWeek,
    totalCompleted,
  };
}

export function calculateGoalProgress(
  goal: LifeGoal,
  habits: HabitItem[],
  logIndex: Map<string, HabitLog>,
  today: Date = new Date(),
  firstDayOfWeek: 0 | 1 = 0
): { linkedCount: number; percent: number } {
  const linked = habits.filter((h) => h.status !== 'archived' && h.goalIds.includes(goal.id));
  if (linked.length === 0) {
    return { linkedCount: 0, percent: goal.status === 'completed' ? 100 : 0 };
  }
  const sum = linked.reduce((acc, h) => {
    const s = calculateHabitStats(h, logIndex, today, firstDayOfWeek);
    return acc + s.completionRate30;
  }, 0);
  return { linkedCount: linked.length, percent: Math.round(sum / linked.length) };
}

export function formatScheduleLabel(habit: HabitItem): string {
  if (habit.frequency === 'daily') return 'Every day';
  if (habit.frequency === 'weekly') return `${habit.targetPerWeek || 1}x / week`;
  const labels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  if (habit.weekdays.length === 7) return 'Every day';
  if (
    habit.weekdays.length === 5 &&
    [1, 2, 3, 4, 5].every((d) => habit.weekdays.includes(d))
  ) {
    return 'Weekdays';
  }
  return habit.weekdays.length > 0
    ? [...habit.weekdays].sort().map((d) => labels[d]).join(', ')
    : 'Custom';
}
