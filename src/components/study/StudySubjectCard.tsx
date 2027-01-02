import React, { useEffect, useRef, useState } from 'react';
import { MotionValue, Reorder, motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  ArrowUpDown,
  ChevronDown,
  ChevronRight,
  GripVertical,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { ChapterSortMode, StudyChapter, StudySubject } from '../../types';
import { formatCompactStudyTime } from '../../lib/study';
import { isInteractiveWidgetTarget } from '../../lib/widgetDragGuard';
import { SPRING_WIDGET } from '../../motion/springs';
import { SmoothCollapse } from '../common/SmoothCollapse';
import { StarRating } from './StarRating';
import { StudyChapterItem, StudyChapterRowActions } from './StudyChapterItem';

export interface StudySubjectStats {
  totalChapters: number;
  completedChapters: number;
  percent: number;
  overdueChapters: number;
  totalStudyMs: number;
}

export interface StudySubjectCardActions {
  onStartSubjectDrag: (e: React.PointerEvent<HTMLElement>, subjectId: string) => void;
  onShouldSuppressSubjectClick: () => boolean;
  onMoveSubjectByOffset: (subjectId: string, delta: -1 | 1) => void;
  onToggleSubjectExpanded: (subjectId: string, nextExpanded: boolean) => void;
  onRateSubject: (subject: StudySubject, next: number) => Promise<void> | void;
  onToggleSubjectSelection: (subjectId: string) => void;
  onEditSubjectDrawer: (subject: StudySubject) => void;
  onRequestDeleteSubject: (subject: StudySubject, chapterCount: number) => void;
  onChangeChapterSort: (subject: StudySubject, sortMode: ChapterSortMode) => Promise<void> | void;
  onReorderChapters: (subjectId: string, orderedIds: string[]) => void;
  onChangeChapterDraft: (subjectId: string, value: string) => void;
  onChangeChapterDueDraft: (subjectId: string, value: string) => void;
  onQuickAddChapter: (subjectId: string) => Promise<void> | void;
}

export interface StudySubjectCardProps {
  subject: StudySubject;
  widgetIdx: number;
  totalWidgets: number;
  isTabsSingle: boolean;
  inGroup: boolean;
  subjChapters: StudyChapter[];
  stats: StudySubjectStats;
  todayKey: string;
  expanded: boolean;
  chapterRenderLimit: number | null;
  isSelected: boolean;
  isDraggingThis: boolean;
  isSettlingThis: boolean;
  isAnySubjectDragging: boolean;
  isAnySubjectSettling: boolean;
  isDropTarget: boolean;
  dragMotionX?: MotionValue<number>;
  dragMotionY?: MotionValue<number>;
  chapterDraft: string;
  chapterDueDraft: string;
  focusedChapterId: string | null;
  draggingChapterId: string | null;
  dragOverChapterId: string | null;
  expandedSubchapters: Record<string, boolean>;
  subExpandedSignature: string;
  subchapterDrafts: Record<string, string>;
  subDraftSignature: string;
  editingSubchapter: { chapterId: string; subchapterId: string; title: string } | null;
  draggingSubchapterId: string | null;
  dragOverSubchapterId: string | null;
  chapterActionsRef: React.MutableRefObject<StudyChapterRowActions>;
  subjectActionsRef: React.MutableRefObject<StudySubjectCardActions>;
}

const StudySubjectCardInner: React.FC<StudySubjectCardProps> = ({
  subject,
  widgetIdx,
  totalWidgets,
  isTabsSingle,
  inGroup,
  subjChapters,
  stats,
  todayKey,
  expanded,
  chapterRenderLimit,
  isSelected,
  isDraggingThis,
  isSettlingThis,
  isAnySubjectDragging,
  isAnySubjectSettling,
  isDropTarget,
  dragMotionX,
  dragMotionY,
  chapterDraft,
  chapterDueDraft,
  focusedChapterId,
  draggingChapterId,
  dragOverChapterId,
  expandedSubchapters,
  subchapterDrafts,
  editingSubchapter,
  draggingSubchapterId,
  dragOverSubchapterId,
  chapterActionsRef,
  subjectActionsRef,
}) => {
  const prefersReduced = useReducedMotion();
  const chaptersHydrated = chapterRenderLimit === null || chapterRenderLimit > 0;
  const baseVisibleChapters =
    chapterRenderLimit === null
      ? subjChapters
      : chapterRenderLimit <= 0
      ? []
      : subjChapters.slice(0, chapterRenderLimit);

  const [chapterOrderPreview, setChapterOrderPreview] = useState<StudyChapter[] | null>(null);
  const isChapterReorderingRef = useRef(false);
  const latestChapterOrderRef = useRef<string[] | null>(null);

  useEffect(() => {
    if (!isChapterReorderingRef.current) {
      setChapterOrderPreview(null);
      latestChapterOrderRef.current = null;
    }
  }, [subjChapters, chapterRenderLimit]);

  const displayChapters = chapterOrderPreview ?? baseVisibleChapters;

  const handleChapterReorderPreview = (next: StudyChapter[]) => {
    setChapterOrderPreview(next);
    latestChapterOrderRef.current = next.map((c) => c.id);
  };

  const handleChapterDragStart = () => {
    isChapterReorderingRef.current = true;
    setChapterOrderPreview(baseVisibleChapters);
    latestChapterOrderRef.current = baseVisibleChapters.map((c) => c.id);
  };

  const handleChapterDragEnd = () => {
    const nextIds = latestChapterOrderRef.current;
    isChapterReorderingRef.current = false;
    latestChapterOrderRef.current = null;
    if (nextIds) {
      const prevIds = baseVisibleChapters.map((c) => c.id);
      const changed =
        nextIds.length === prevIds.length && nextIds.some((id, idx) => id !== prevIds[idx]);
      if (changed) {
        subjectActionsRef.current.onReorderChapters(subject.id, nextIds);
        return;
      }
    }
    setChapterOrderPreview(null);
  };

  const canDragCard = !isTabsSingle && !inGroup;

  const handleCardPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (!canDragCard) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (isInteractiveWidgetTarget(e.target)) return;
    subjectActionsRef.current.onStartSubjectDrag(e, subject.id);
  };

  const isElevatedDrag = isDraggingThis || isSettlingThis;

  return (
    <motion.article
      layout={isElevatedDrag || prefersReduced || isTabsSingle || inGroup ? false : 'position'}
      animate={prefersReduced ? undefined : { scale: isDraggingThis ? 1.02 : 1 }}
      transition={prefersReduced ? { duration: 0 } : SPRING_WIDGET}
      onPointerDown={handleCardPointerDown}
      data-study-subject-card={isTabsSingle ? undefined : subject.id}
      data-study-widget-key={isTabsSingle || inGroup ? undefined : subject.id}
      style={
        isElevatedDrag && dragMotionX && dragMotionY
          ? {
              x: dragMotionX,
              y: dragMotionY,
              zIndex: isDraggingThis ? 30 : 25,
              boxShadow: isDraggingThis
                ? '0 14px 30px -10px color-mix(in srgb, var(--accent-primary) 28%, rgba(15, 23, 42, 0.24)), inset 0 1px 0 var(--glass-highlight, transparent)'
                : undefined,
            }
          : { zIndex: 1 }
      }
      className={`${
        !isTabsSingle && !isAnySubjectDragging && !isAnySubjectSettling && !isElevatedDrag && widgetIdx >= 3
          ? 'ld-perf-section '
          : ''
      }ld-frosted-surface relative flex flex-col rounded-2xl border bg-[var(--surface-card)] overflow-hidden min-w-0 transition-colors duration-150 ${
        isDraggingThis
          ? 'cursor-grabbing border-[var(--accent-primary)]/65 ring-1 ring-[var(--accent-primary)]/30 select-none'
          : isSelected
          ? 'border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/35'
          : isDropTarget
          ? 'border-dashed border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/35 shadow-md'
          : 'border-[var(--border-muted)]'
      }`}
    >
      {/* Subject Header */}
      <div
        className={`border-b border-[var(--border-muted)]/70 px-3.5 py-3 space-y-2.5 ${
          canDragCard ? (isDraggingThis ? 'cursor-grabbing' : 'cursor-grab') : ''
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-1.5 min-w-0 flex-1">
            {canDragCard && (
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  subjectActionsRef.current.onStartSubjectDrag(e, subject.id);
                }}
                onKeyDown={(e) => {
                  if ((e.key === 'ArrowLeft' || e.key === 'ArrowUp') && widgetIdx > 0) {
                    e.preventDefault();
                    subjectActionsRef.current.onMoveSubjectByOffset(subject.id, -1);
                  } else if (
                    (e.key === 'ArrowRight' || e.key === 'ArrowDown') &&
                    widgetIdx < totalWidgets - 1
                  ) {
                    e.preventDefault();
                    subjectActionsRef.current.onMoveSubjectByOffset(subject.id, 1);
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

            <div
              onClick={
                isTabsSingle
                  ? undefined
                  : () => {
                      if (subjectActionsRef.current.onShouldSuppressSubjectClick()) return;
                      subjectActionsRef.current.onToggleSubjectExpanded(subject.id, !expanded);
                    }
              }
              className={`flex items-start gap-2 min-w-0 flex-1 text-left ${
                isTabsSingle ? 'cursor-default' : canDragCard ? 'cursor-pointer' : 'cursor-pointer'
              }`}
            >
              {!isTabsSingle && (
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    subjectActionsRef.current.onToggleSubjectExpanded(subject.id, !expanded);
                  }}
                  aria-expanded={expanded}
                  aria-label={`${expanded ? 'Collapse' : 'Expand'} ${subject.name}`}
                  className="mt-0.5 shrink-0 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--accent-primary)] cursor-pointer"
                >
                  {expanded ? (
                    <ChevronDown className="h-4 w-4" />
                  ) : (
                    <ChevronRight className="h-4 w-4" />
                  )}
                </button>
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
                    onChange={(next) => void subjectActionsRef.current.onRateSubject(subject, next)}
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
            </div>
          </div>

          <div
            className="flex items-center gap-0.5 shrink-0"
            data-no-drag="true"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <input
              type="checkbox"
              checked={isSelected}
              onChange={() => subjectActionsRef.current.onToggleSubjectSelection(subject.id)}
              onClick={(e) => e.stopPropagation()}
              aria-label={`Select ${subject.name}`}
              title={`Select ${subject.name} to group, ungroup, or delete`}
              className="mr-1 h-4 w-4 rounded border-[var(--input-border)] accent-[var(--accent-primary)] cursor-pointer shrink-0"
            />
            <button
              type="button"
              onClick={() => subjectActionsRef.current.onEditSubjectDrawer(subject)}
              className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] cursor-pointer"
              aria-label={`Edit ${subject.name}`}
              title="Edit subject"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() =>
                subjectActionsRef.current.onRequestDeleteSubject(subject, subjChapters.length)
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
              className="h-full rounded-full transition-[width] duration-200"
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
      <SmoothCollapse
        open={expanded && chaptersHydrated}
        unmountWhenClosed={!isTabsSingle}
      >
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="flex flex-col gap-2 p-3"
        >
          {subjChapters.length > 1 && (
            <div className="flex items-center justify-between gap-2 pb-1">
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--text-secondary)]">
                <ArrowUpDown className="h-3 w-3" />
                Sort chapters
              </span>
              <select
                value={subject.chapterSort || 'custom'}
                onChange={(e) =>
                  void subjectActionsRef.current.onChangeChapterSort(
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
            <Reorder.Group
              as="div"
              axis="y"
              values={displayChapters}
              onReorder={handleChapterReorderPreview}
              layoutScroll
              className={`space-y-2 overflow-y-auto px-1 -mx-1 py-0.5 ${
                isTabsSingle ? 'max-h-[520px]' : 'max-h-[380px]'
              }`}
            >
              {displayChapters.map((ch, chIdx) => {
                const isEditingCh = editingSubchapter?.chapterId === ch.id;
                return (
                  <StudyChapterItem
                    key={ch.id}
                    chapter={ch}
                    subjectId={subject.id}
                    chIdx={chIdx}
                    totalChapters={subjChapters.length}
                    todayKey={todayKey}
                    isFocused={focusedChapterId === ch.id}
                    isChapterDragging={draggingChapterId === ch.id}
                    isChapterDropTarget={
                      dragOverChapterId === ch.id &&
                      draggingChapterId !== null &&
                      draggingChapterId !== ch.id
                    }
                    subExpanded={Boolean(expandedSubchapters[ch.id])}
                    subchapterDraft={subchapterDrafts[ch.id] || ''}
                    editingSubchapterId={isEditingCh ? editingSubchapter.subchapterId : null}
                    editingSubchapterTitle={isEditingCh ? editingSubchapter.title : ''}
                    draggingSubchapterId={draggingSubchapterId}
                    dragOverSubchapterId={dragOverSubchapterId}
                    onChapterDragStart={handleChapterDragStart}
                    onChapterDragEnd={handleChapterDragEnd}
                    actionsRef={chapterActionsRef}
                  />
                );
              })}
            </Reorder.Group>
          )}

          {/* Fast Enter-to-add Chapter Input */}
          <div className="flex flex-col gap-2 pt-2 border-t border-[var(--border-muted)]/60">
            <input
              type="text"
              value={chapterDraft}
              onChange={(e) =>
                subjectActionsRef.current.onChangeChapterDraft(subject.id, e.target.value)
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void subjectActionsRef.current.onQuickAddChapter(subject.id);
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
                value={chapterDueDraft}
                onChange={(e) => {
                  const raw = e.target.value;
                  const normalized = raw.replace(/^(\d{4})\d+-/, '$1-');
                  subjectActionsRef.current.onChangeChapterDueDraft(subject.id, normalized);
                }}
                aria-label={`Optional due date for new chapter in ${subject.name}`}
                className="h-8 flex-1 min-w-0 rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2 text-xs text-[var(--text-secondary)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
              <button
                type="button"
                disabled={!chapterDraft.trim()}
                onClick={() => void subjectActionsRef.current.onQuickAddChapter(subject.id)}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border-muted)] bg-[var(--surface-elevated)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-40 cursor-pointer shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </div>
          </div>
        </div>
      </SmoothCollapse>
    </motion.article>
  );
};

export const StudySubjectCard = React.memo(
  StudySubjectCardInner,
  (prev, next) =>
    prev.subject === next.subject &&
    prev.widgetIdx === next.widgetIdx &&
    prev.totalWidgets === next.totalWidgets &&
    prev.isTabsSingle === next.isTabsSingle &&
    prev.inGroup === next.inGroup &&
    prev.subjChapters === next.subjChapters &&
    prev.stats.totalChapters === next.stats.totalChapters &&
    prev.stats.completedChapters === next.stats.completedChapters &&
    prev.stats.percent === next.stats.percent &&
    prev.stats.overdueChapters === next.stats.overdueChapters &&
    prev.stats.totalStudyMs === next.stats.totalStudyMs &&
    prev.todayKey === next.todayKey &&
    prev.expanded === next.expanded &&
    prev.chapterRenderLimit === next.chapterRenderLimit &&
    prev.isSelected === next.isSelected &&
    prev.isDraggingThis === next.isDraggingThis &&
    prev.isSettlingThis === next.isSettlingThis &&
    prev.isAnySubjectDragging === next.isAnySubjectDragging &&
    prev.isAnySubjectSettling === next.isAnySubjectSettling &&
    prev.isDropTarget === next.isDropTarget &&
    prev.dragMotionX === next.dragMotionX &&
    prev.dragMotionY === next.dragMotionY &&
    prev.chapterDraft === next.chapterDraft &&
    prev.chapterDueDraft === next.chapterDueDraft &&
    prev.focusedChapterId === next.focusedChapterId &&
    prev.draggingChapterId === next.draggingChapterId &&
    prev.dragOverChapterId === next.dragOverChapterId &&
    prev.subExpandedSignature === next.subExpandedSignature &&
    prev.subDraftSignature === next.subDraftSignature &&
    prev.editingSubchapter?.chapterId === next.editingSubchapter?.chapterId &&
    prev.editingSubchapter?.subchapterId === next.editingSubchapter?.subchapterId &&
    prev.editingSubchapter?.title === next.editingSubchapter?.title &&
    prev.draggingSubchapterId === next.draggingSubchapterId &&
    prev.dragOverSubchapterId === next.dragOverSubchapterId &&
    prev.chapterActionsRef === next.chapterActionsRef &&
    prev.subjectActionsRef === next.subjectActionsRef
);
