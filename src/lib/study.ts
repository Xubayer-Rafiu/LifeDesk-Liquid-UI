import {
  ChapterSortMode,
  StudyChapter,
  StudySession,
  StudySubchapter,
  StudySubject,
} from '../types';
import { toDateKey } from './habits';

export type ChapterScheduleState = 'completed' | 'overdue' | 'today' | 'upcoming' | 'unscheduled';

export function formatStudyDuration(ms: number): string {
  const safeMs = Math.max(0, Math.floor(ms));
  const totalSec = Math.floor(safeMs / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function formatCompactStudyTime(ms: number): string {
  const safeMs = Math.max(0, Math.floor(ms));
  const totalMin = Math.floor(safeMs / 60000);
  const totalSec = Math.floor(safeMs / 1000);
  if (totalSec < 60) return `${totalSec}s`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h}h`;
  return `${m}m`;
}

export function isChapterScheduledOnDate(chapter: StudyChapter, dateKey: string): boolean {
  if (Array.isArray(chapter.scheduledDates) && chapter.scheduledDates.includes(dateKey)) {
    return true;
  }
  if (chapter.startDate && chapter.dueDate) {
    return dateKey >= chapter.startDate && dateKey <= chapter.dueDate;
  }
  if (chapter.dueDate) {
    return chapter.dueDate === dateKey;
  }
  if (chapter.startDate) {
    return chapter.startDate === dateKey;
  }
  return false;
}

export function getChapterScheduleState(
  chapter: StudyChapter,
  todayKey: string = toDateKey(new Date())
): ChapterScheduleState {
  if (chapter.completed) return 'completed';

  const hasDates =
    Boolean(chapter.startDate) ||
    Boolean(chapter.dueDate) ||
    (Array.isArray(chapter.scheduledDates) && chapter.scheduledDates.length > 0);

  if (!hasDates) return 'unscheduled';

  // Determine effective latest scheduled date to detect overdue
  const allScheduled = [
    ...(chapter.dueDate ? [chapter.dueDate] : []),
    ...(Array.isArray(chapter.scheduledDates) ? chapter.scheduledDates : []),
  ].filter(Boolean);

  if (chapter.dueDate && chapter.dueDate < todayKey) {
    return 'overdue';
  }
  if (isChapterScheduledOnDate(chapter, todayKey)) {
    return 'today';
  }
  if (allScheduled.length > 0 && allScheduled.every((d) => d < todayKey)) {
    return 'overdue';
  }
  if (chapter.startDate && !chapter.dueDate && chapter.startDate < todayKey) {
    return 'overdue';
  }
  return 'upcoming';
}

export function getChapterDateSummary(chapter: StudyChapter): string {
  if (chapter.startDate && chapter.dueDate && chapter.startDate !== chapter.dueDate) {
    return `${chapter.startDate} → ${chapter.dueDate}`;
  }
  if (chapter.dueDate) return `Due ${chapter.dueDate}`;
  if (chapter.startDate) return `Starts ${chapter.startDate}`;
  if (Array.isArray(chapter.scheduledDates) && chapter.scheduledDates.length > 0) {
    if (chapter.scheduledDates.length === 1) return chapter.scheduledDates[0];
    return `${chapter.scheduledDates.length} days scheduled`;
  }
  return 'Unscheduled';
}

export interface SubjectProgressStats {
  totalChapters: number;
  completedChapters: number;
  remainingChapters: number;
  overdueChapters: number;
  dueTodayChapters: number;
  percent: number;
  totalStudyMs: number;
}

export function getSubjectProgress(
  subjectId: string,
  chapters: StudyChapter[],
  sessions: StudySession[],
  todayKey: string = toDateKey(new Date())
): SubjectProgressStats {
  const subjChapters = chapters.filter((c) => c.subjectId === subjectId);
  const completedChapters = subjChapters.filter((c) => c.completed).length;
  const totalChapters = subjChapters.length;
  const overdueChapters = subjChapters.filter(
    (c) => getChapterScheduleState(c, todayKey) === 'overdue'
  ).length;
  const dueTodayChapters = subjChapters.filter(
    (c) => getChapterScheduleState(c, todayKey) === 'today'
  ).length;
  const totalStudyMs = sessions
    .filter((s) => s.subjectId === subjectId)
    .reduce((sum, s) => sum + (s.durationMs || 0), 0);
  const percent = totalChapters > 0 ? Math.round((completedChapters / totalChapters) * 100) : 0;

  return {
    totalChapters,
    completedChapters,
    remainingChapters: totalChapters - completedChapters,
    overdueChapters,
    dueTodayChapters,
    percent,
    totalStudyMs,
  };
}

export interface OverallStudySummary {
  subjectCount: number;
  totalChapters: number;
  completedChapters: number;
  overdueChapters: number;
  todayChapters: number;
  upcomingChapters: number;
  overallPercent: number;
  todayStudyMs: number;
  totalStudyMs: number;
}

export function getOverallStudySummary(
  subjects: StudySubject[],
  chapters: StudyChapter[],
  sessions: StudySession[],
  todayKey: string = toDateKey(new Date())
): OverallStudySummary {
  const totalChapters = chapters.length;
  const completedChapters = chapters.filter((c) => c.completed).length;
  let overdueChapters = 0;
  let todayChapters = 0;
  let upcomingChapters = 0;
  for (const ch of chapters) {
    const state = getChapterScheduleState(ch, todayKey);
    if (state === 'overdue') overdueChapters++;
    else if (state === 'today') todayChapters++;
    else if (state === 'upcoming') upcomingChapters++;
  }
  const todayStudyMs = sessions
    .filter((s) => s.dateKey === todayKey)
    .reduce((sum, s) => sum + (s.durationMs || 0), 0);
  const totalStudyMs = sessions.reduce((sum, s) => sum + (s.durationMs || 0), 0);

  return {
    subjectCount: subjects.length,
    totalChapters,
    completedChapters,
    overdueChapters,
    todayChapters,
    upcomingChapters,
    overallPercent: totalChapters > 0 ? Math.round((completedChapters / totalChapters) * 100) : 0,
    todayStudyMs,
    totalStudyMs,
  };
}

export function clampImportance(value: unknown): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.min(5, Math.round(num)));
}

export interface ParsedNameBatch {
  names: string[];
  skippedDuplicates: number;
}

/**
 * Splits a single- or comma-separated input into trimmed, non-empty names.
 * Deduplicates case-insensitively both within the batch and against existingNames.
 */
export function parseCommaSeparatedNames(
  raw: string,
  existingNames: Iterable<string> = []
): ParsedNameBatch {
  const seen = new Set<string>();
  for (const existing of existingNames) {
    const key = existing.trim().toLowerCase();
    if (key) seen.add(key);
  }

  const names: string[] = [];
  let skippedDuplicates = 0;

  for (const part of raw.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) {
      skippedDuplicates++;
      continue;
    }
    seen.add(key);
    names.push(trimmed);
  }

  return { names, skippedDuplicates };
}

/**
 * Returns a new sorted array of chapters without mutating chapter.order,
 * ensuring switching back to 'custom' always restores the saved custom order.
 */
export function sortChapters(
  chapters: StudyChapter[],
  mode: ChapterSortMode = 'custom'
): StudyChapter[] {
  const copy = [...chapters];
  const byOrder = (a: StudyChapter, b: StudyChapter) =>
    (a.order ?? 0) - (b.order ?? 0) || a.createdAt.localeCompare(b.createdAt);

  switch (mode) {
    case 'importance_desc':
      return copy.sort(
        (a, b) => clampImportance(b.importance) - clampImportance(a.importance) || byOrder(a, b)
      );
    case 'importance_asc':
      return copy.sort(
        (a, b) => clampImportance(a.importance) - clampImportance(b.importance) || byOrder(a, b)
      );
    case 'alphabetical':
      return copy.sort(
        (a, b) =>
          a.title.localeCompare(b.title, undefined, { sensitivity: 'base', numeric: true }) ||
          byOrder(a, b)
      );
    case 'custom':
    default:
      return copy.sort(byOrder);
  }
}

export function isSubchaptersEnabled(chapter: StudyChapter): boolean {
  return Boolean(chapter.subchaptersEnabled);
}

export function getSortedSubchapters(chapter: StudyChapter): StudySubchapter[] {
  if (!Array.isArray(chapter.subchapters) || chapter.subchapters.length === 0) {
    return [];
  }
  return [...chapter.subchapters].sort(
    (a, b) => (a.order ?? 0) - (b.order ?? 0) || a.createdAt.localeCompare(b.createdAt)
  );
}

export function getSubchapterStats(chapter: StudyChapter): {
  total: number;
  completed: number;
  percent: number;
} {
  const list = getSortedSubchapters(chapter);
  const total = list.length;
  const completed = list.filter((sc) => sc.completed).length;
  return {
    total,
    completed,
    percent: total > 0 ? Math.round((completed / total) * 100) : 0,
  };
}

/**
 * Returns a new ordered subchapter array with normalized order indices (0..n-1).
 * Never mutates the input array.
 */
export function reorderSubchaptersList(
  subchapters: StudySubchapter[],
  sourceId: string,
  targetId: string,
  nowIso: string = new Date().toISOString()
): StudySubchapter[] {
  if (!sourceId || !targetId || sourceId === targetId) return [...subchapters];
  const sorted = [...subchapters].sort(
    (a, b) => (a.order ?? 0) - (b.order ?? 0) || a.createdAt.localeCompare(b.createdAt)
  );
  const sourceIdx = sorted.findIndex((s) => s.id === sourceId);
  const targetIdx = sorted.findIndex((s) => s.id === targetId);
  if (sourceIdx === -1 || targetIdx === -1) return sorted;
  const [moved] = sorted.splice(sourceIdx, 1);
  sorted.splice(targetIdx, 0, moved);
  return sorted.map((sc, idx) =>
    sc.order === idx ? sc : { ...sc, order: idx, updatedAt: nowIso }
  );
}

/**
 * Computes only the StudyChapter records whose order changed after reordering
 * a (possibly sliced) ordered list of chapter IDs. Preserves any unrendered
 * tail chapters and all nested subchapters intact.
 */
export function reorderChaptersByIds(
  chapters: StudyChapter[],
  orderedIds: string[],
  nowIso: string = new Date().toISOString()
): StudyChapter[] {
  if (chapters.length === 0 || orderedIds.length === 0) return [];
  const byId = new Map(chapters.map((ch) => [ch.id, ch]));
  const placed = new Set<string>();
  const nextList: StudyChapter[] = [];

  for (const id of orderedIds) {
    const ch = byId.get(id);
    if (ch && !placed.has(id)) {
      placed.add(id);
      nextList.push(ch);
    }
  }
  for (const ch of chapters) {
    if (!placed.has(ch.id)) {
      nextList.push(ch);
    }
  }

  const changed: StudyChapter[] = [];
  nextList.forEach((ch, idx) => {
    if (ch.order !== idx) {
      changed.push({ ...ch, order: idx, updatedAt: nowIso });
    }
  });
  return changed;
}

export type SubjectGridWidget =
  | {
      kind: 'single';
      key: string;
      subject: StudySubject;
      subjects: StudySubject[];
      sortOrder: number;
    }
  | {
      kind: 'group';
      key: string;
      groupId: string;
      subjects: StudySubject[];
      sortOrder: number;
    };

/**
 * Organizes subjects into an ordered list of grid widgets (single cards or merged groups).
 * Any group with fewer than 2 members automatically renders as a single ungrouped card.
 */
export function buildSubjectGridWidgets(subjects: StudySubject[]): SubjectGridWidget[] {
  const byOrder = (a: StudySubject, b: StudySubject) =>
    (a.order ?? 0) - (b.order ?? 0) || a.createdAt.localeCompare(b.createdAt);

  const byGroupOrder = (a: StudySubject, b: StudySubject) =>
    (a.groupOrder ?? a.order ?? 0) - (b.groupOrder ?? b.order ?? 0) || byOrder(a, b);

  const grouped = new Map<string, StudySubject[]>();
  const ungrouped: StudySubject[] = [];

  for (const subj of [...subjects].sort(byOrder)) {
    const gid = typeof subj.groupId === 'string' && subj.groupId.trim() ? subj.groupId.trim() : null;
    if (gid) {
      const list = grouped.get(gid);
      if (list) list.push(subj);
      else grouped.set(gid, [subj]);
    } else {
      ungrouped.push(subj);
    }
  }

  const widgets: (SubjectGridWidget & { createdAt: string })[] = [];

  for (const subj of ungrouped) {
    widgets.push({
      kind: 'single',
      key: subj.id,
      subject: subj,
      subjects: [subj],
      sortOrder: subj.order ?? 0,
      createdAt: subj.createdAt,
    });
  }

  for (const [groupId, members] of grouped.entries()) {
    const sortedMembers = [...members].sort(byGroupOrder);
    if (sortedMembers.length < 2) {
      const only = sortedMembers[0];
      widgets.push({
        kind: 'single',
        key: only.id,
        subject: only,
        subjects: [only],
        sortOrder: only.order ?? 0,
        createdAt: only.createdAt,
      });
    } else {
      const minOrder = sortedMembers.reduce(
        (min, s) => Math.min(min, s.order ?? 0),
        sortedMembers[0].order ?? 0
      );
      widgets.push({
        kind: 'group',
        key: `group:${groupId}`,
        groupId,
        subjects: sortedMembers,
        sortOrder: minOrder,
        createdAt: sortedMembers[0].createdAt,
      });
    }
  }

  widgets.sort(
    (a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt)
  );

  return widgets.map(({ createdAt: _createdAt, ...widget }) => widget);
}

/**
 * Moves a grid widget (single subject or entire group) to the position of targetKey.
 * Returns only the StudySubject records whose order changed.
 */
export function reorderSubjectGridWidgets(
  subjects: StudySubject[],
  sourceKey: string,
  targetKey: string,
  nowIso: string = new Date().toISOString()
): StudySubject[] {
  if (!sourceKey || !targetKey || sourceKey === targetKey) return [];
  const widgets = buildSubjectGridWidgets(subjects);
  const sourceIdx = widgets.findIndex((w) => w.key === sourceKey);
  const targetIdx = widgets.findIndex((w) => w.key === targetKey);
  if (sourceIdx === -1 || targetIdx === -1) return [];

  const nextWidgets = [...widgets];
  const [moved] = nextWidgets.splice(sourceIdx, 1);
  nextWidgets.splice(targetIdx, 0, moved);

  const changed: StudySubject[] = [];
  let cursor = 0;
  for (const w of nextWidgets) {
    for (const subj of w.subjects) {
      if (subj.order !== cursor) {
        changed.push({ ...subj, order: cursor, updatedAt: nowIso });
      }
      cursor++;
    }
  }
  return changed;
}

/**
 * Merges 2+ existing subjects into one grouped widget without duplicating or deleting data.
 * Cleans up any leftover 1-member source group automatically.
 * Returns only the StudySubject records that changed.
 */
export function mergeSubjectsIntoGroup(
  subjects: StudySubject[],
  selectedIds: Iterable<string>,
  newGroupId: string,
  nowIso: string = new Date().toISOString()
): StudySubject[] {
  const wanted = new Set(Array.from(selectedIds).filter(Boolean));
  const byOrder = (a: StudySubject, b: StudySubject) =>
    (a.order ?? 0) - (b.order ?? 0) || a.createdAt.localeCompare(b.createdAt);

  const ordered = [...subjects].sort(byOrder);
  const selectedMembers = ordered.filter((s) => wanted.has(s.id));
  if (selectedMembers.length < 2) return [];

  const selectedSet = new Set(selectedMembers.map((s) => s.id));
  const insertAt = ordered.findIndex((s) => selectedSet.has(s.id));

  // Build updated flat order placing the merged block at the earliest selected position
  const before = ordered.slice(0, insertAt).filter((s) => !selectedSet.has(s.id));
  const after = ordered.slice(insertAt).filter((s) => !selectedSet.has(s.id));
  const nextFlat = [...before, ...selectedMembers, ...after];

  // Count remaining members in any other existing groups
  const remainingGroupCounts = new Map<string, number>();
  for (const s of nextFlat) {
    if (selectedSet.has(s.id)) continue;
    const gid = typeof s.groupId === 'string' && s.groupId.trim() ? s.groupId.trim() : null;
    if (gid) {
      remainingGroupCounts.set(gid, (remainingGroupCounts.get(gid) || 0) + 1);
    }
  }

  const changed: StudySubject[] = [];
  nextFlat.forEach((subj, idx) => {
    if (selectedSet.has(subj.id)) {
      const groupOrder = selectedMembers.findIndex((m) => m.id === subj.id);
      changed.push({
        ...subj,
        groupId: newGroupId,
        groupOrder,
        order: idx,
        updatedAt: nowIso,
      });
      return;
    }

    const gid = typeof subj.groupId === 'string' && subj.groupId.trim() ? subj.groupId.trim() : null;
    const dissolve = gid !== null && (remainingGroupCounts.get(gid) || 0) < 2;
    if (dissolve || subj.order !== idx) {
      changed.push({
        ...subj,
        ...(dissolve ? { groupId: null, groupOrder: undefined } : {}),
        order: idx,
        updatedAt: nowIso,
      });
    }
  });

  return changed;
}

/**
 * Ungroups all subjects in groupId, preserving their order and all subject/chapter data.
 * Returns only the StudySubject records that changed.
 */
export function ungroupSubjects(
  subjects: StudySubject[],
  groupId: string,
  nowIso: string = new Date().toISOString()
): StudySubject[] {
  const target = groupId.trim();
  if (!target) return [];
  const changed: StudySubject[] = [];
  for (const subj of subjects) {
    if ((subj.groupId || null) === target) {
      changed.push({
        ...subj,
        groupId: null,
        groupOrder: undefined,
        updatedAt: nowIso,
      });
    }
  }
  return changed;
}

/**
 * Removes selected subjects from any groups they belong to.
 * Any remaining group left with fewer than 2 members is automatically dissolved.
 * Returns only the StudySubject records that changed.
 */
export function ungroupSelectedSubjects(
  subjects: StudySubject[],
  selectedIds: Iterable<string>,
  nowIso: string = new Date().toISOString()
): StudySubject[] {
  const wanted = new Set(Array.from(selectedIds).filter(Boolean));
  if (wanted.size === 0) return [];

  const remainingByGroup = new Map<string, StudySubject[]>();
  for (const subj of subjects) {
    const gid = typeof subj.groupId === 'string' && subj.groupId.trim() ? subj.groupId.trim() : null;
    if (!gid || wanted.has(subj.id)) continue;
    const list = remainingByGroup.get(gid);
    if (list) list.push(subj);
    else remainingByGroup.set(gid, [subj]);
  }

  for (const list of remainingByGroup.values()) {
    list.sort(
      (a, b) =>
        (a.groupOrder ?? a.order ?? 0) - (b.groupOrder ?? b.order ?? 0) ||
        (a.order ?? 0) - (b.order ?? 0) ||
        a.createdAt.localeCompare(b.createdAt)
    );
  }

  const changed: StudySubject[] = [];
  for (const subj of subjects) {
    const gid = typeof subj.groupId === 'string' && subj.groupId.trim() ? subj.groupId.trim() : null;
    if (!gid) continue;

    if (wanted.has(subj.id)) {
      changed.push({
        ...subj,
        groupId: null,
        groupOrder: undefined,
        updatedAt: nowIso,
      });
      continue;
    }

    const remaining = remainingByGroup.get(gid) || [];
    if (remaining.length < 2) {
      changed.push({
        ...subj,
        groupId: null,
        groupOrder: undefined,
        updatedAt: nowIso,
      });
    } else {
      const nextGroupOrder = remaining.findIndex((m) => m.id === subj.id);
      if (nextGroupOrder !== -1 && subj.groupOrder !== nextGroupOrder) {
        changed.push({
          ...subj,
          groupOrder: nextGroupOrder,
          updatedAt: nowIso,
        });
      }
    }
  }

  return changed;
}

