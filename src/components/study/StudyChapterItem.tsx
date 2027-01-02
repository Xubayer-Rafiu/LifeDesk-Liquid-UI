import React, { useState } from 'react';
import { Reorder, useDragControls, useReducedMotion } from 'motion/react';
import { StudyChapter, StudySubchapter } from '../../types';
import {
  getChapterDateSummary,
  getChapterScheduleState,
  getSortedSubchapters,
  getSubchapterStats,
  isSubchaptersEnabled,
} from '../../lib/study';
import { isInteractiveWidgetTarget } from '../../lib/widgetDragGuard';
import { SPRING_WIDGET } from '../../motion/springs';
import { SmoothCollapse } from '../common/SmoothCollapse';
import { StarRating } from './StarRating';

export interface StudyChapterRowActions {
  onStartChapterDrag: (e: React.PointerEvent<HTMLElement>, subjectId: string, chapterId: string) => void;
  onMoveChapterByOffset: (subjectId: string, chapterId: string, delta: -1 | 1) => void;
  onToggleChapterCompleted: (chapter: StudyChapter) => Promise<void> | void;
  onRateChapter: (chapter: StudyChapter, next: number) => Promise<void> | void;
  onFocusChapter: (chapter: StudyChapter) => void;
  onToggleSubchaptersEnabled: (chapter: StudyChapter) => Promise<void> | void;
  onEditChapterDrawer: (chapter: StudyChapter) => void;
  onRequestDeleteChapter: (chapter: StudyChapter) => void;
  onToggleSubExpanded: (chapterId: string) => void;
  onStartSubchapterDrag: (e: React.PointerEvent<HTMLElement>, chapterId: string, subchapterId: string) => void;
  onMoveSubchapterByOffset: (chapter: StudyChapter, subchapterId: string, delta: -1 | 1) => void;
  onToggleSubchapterCompleted: (chapter: StudyChapter, sc: StudySubchapter) => Promise<void> | void;
  onStartEditSubchapter: (chapterId: string, subchapterId: string, title: string) => void;
  onChangeEditSubchapterTitle: (title: string) => void;
  onSaveEditSubchapter: (chapter: StudyChapter) => Promise<void> | void;
  onCancelEditSubchapter: () => void;
  onRequestDeleteSubchapter: (chapterId: string, sc: StudySubchapter) => void;
  onChangeSubchapterDraft: (chapterId: string, value: string) => void;
  onAddSubchapters: (chapter: StudyChapter) => Promise<void> | void;
}

interface StudyChapterItemProps {
  chapter: StudyChapter;
  subjectId: string;
  chIdx: number;
  totalChapters: number;
  todayKey: string;
  isFocused: boolean;
  isChapterDragging: boolean;
  isChapterDropTarget: boolean;
  subExpanded: boolean;
  subchapterDraft: string;
  editingSubchapterId: string | null;
  editingSubchapterTitle: string;
  draggingSubchapterId: string | null;
  dragOverSubchapterId: string | null;
  onChapterDragStart?: () => void;
  onChapterDragEnd?: () => void;
  actionsRef: React.MutableRefObject<StudyChapterRowActions>;
}

const GripIcon = (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5" aria-hidden="true">
    <circle cx="9" cy="12" r="1" />
    <circle cx="9" cy="5" r="1" />
    <circle cx="9" cy="19" r="1" />
    <circle cx="15" cy="12" r="1" />
    <circle cx="15" cy="5" r="1" />
    <circle cx="15" cy="19" r="1" />
  </svg>
);

const SubGripIcon = (
  <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-3 w-3" aria-hidden="true">
    <circle cx="9" cy="12" r="1" />
    <circle cx="9" cy="5" r="1" />
    <circle cx="9" cy="19" r="1" />
    <circle cx="15" cy="12" r="1" />
    <circle cx="15" cy="5" r="1" />
    <circle cx="15" cy="19" r="1" />
  </svg>
);

const PlayIcon = (
  <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-3 w-3" aria-hidden="true">
    <polygon points="6 3 20 12 6 21 6 3" />
  </svg>
);

const ListTreeIcon = (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5" aria-hidden="true">
    <path d="M21 12h-8" />
    <path d="M21 6H8" />
    <path d="M21 18h-8" />
    <path d="M3 6v4c0 1.1.9 2 2 2h3" />
    <path d="M3 10v6c0 1.1.9 2 2 2h3" />
  </svg>
);

const PencilIcon = (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5" aria-hidden="true">
    <path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z" />
  </svg>
);

const SmallPencilIcon = (
  <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-3 w-3" aria-hidden="true">
    <path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z" />
  </svg>
);

const TrashIcon = (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5" aria-hidden="true">
    <path d="M3 6h18" />
    <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
    <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
  </svg>
);

const SmallTrashIcon = (
  <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-3 w-3" aria-hidden="true">
    <path d="M3 6h18" />
    <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
    <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
  </svg>
);

const ChevronDownIcon = (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5 shrink-0" aria-hidden="true">
    <path d="m6 9 6 6 6-6" />
  </svg>
);

const ChevronRightIcon = (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5 shrink-0" aria-hidden="true">
    <path d="m9 18 6-6-6-6" />
  </svg>
);

const CheckIcon = (
  <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-3 w-3" aria-hidden="true">
    <path d="M20 6 9 17l-5-5" />
  </svg>
);

const XIcon = (
  <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-3 w-3" aria-hidden="true">
    <path d="M18 6 6 18" />
    <path d="m6 6 12 12" />
  </svg>
);

const PlusIcon = (
  <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-3 w-3" aria-hidden="true">
    <path d="M5 12h14" />
    <path d="M12 5v14" />
  </svg>
);

export const StudyChapterItem: React.FC<StudyChapterItemProps> = React.memo(({
  chapter: ch,
  subjectId,
  chIdx,
  totalChapters,
  todayKey,
  isFocused,
  isChapterDragging,
  isChapterDropTarget,
  subExpanded,
  subchapterDraft,
  editingSubchapterId,
  editingSubchapterTitle,
  draggingSubchapterId,
  dragOverSubchapterId,
  onChapterDragStart,
  onChapterDragEnd,
  actionsRef,
}) => {
  const prefersReduced = useReducedMotion();
  const dragControls = useDragControls();
  const [isDraggingLocal, setIsDraggingLocal] = useState(false);

  const state = getChapterScheduleState(ch, todayKey);
  const subEnabled = isSubchaptersEnabled(ch);
  const subList = subEnabled ? getSortedSubchapters(ch) : [];
  const subStats = subEnabled ? getSubchapterStats(ch) : null;
  const effectiveSubExpanded = subEnabled && subExpanded;
  const activeDragging = isDraggingLocal || isChapterDragging;

  const handleRowPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (isInteractiveWidgetTarget(e.target)) return;
    e.stopPropagation();
    dragControls.start(e);
  };

  const handleGripPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    dragControls.start(e);
  };

  return (
    <Reorder.Item
      as="div"
      value={ch}
      id={ch.id}
      layout="position"
      dragListener={false}
      dragControls={dragControls}
      dragElastic={0.04}
      dragMomentum={false}
      transition={prefersReduced ? { duration: 0 } : SPRING_WIDGET}
      whileDrag={
        prefersReduced
          ? { zIndex: 30 }
          : {
              scale: 1.02,
              zIndex: 30,
              boxShadow:
                '0 14px 30px -10px color-mix(in srgb, var(--accent-primary) 28%, rgba(15, 23, 42, 0.24)), inset 0 1px 0 var(--glass-highlight, transparent)',
            }
      }
      onDragStart={() => {
        setIsDraggingLocal(true);
        onChapterDragStart?.();
      }}
      onDragEnd={() => {
        setIsDraggingLocal(false);
        onChapterDragEnd?.();
      }}
      onPointerDown={handleRowPointerDown}
      data-study-chapter-row={ch.id}
      data-study-chapter-subject={subjectId}
      style={{ position: 'relative' }}
      className={`flex flex-col gap-2 rounded-xl border px-2.5 py-2.5 transition-colors select-none ${
        activeDragging
          ? 'cursor-grabbing border-[var(--accent-primary)]/60 ring-1 ring-[var(--accent-primary)]/25 bg-[var(--surface-card)]'
          : isChapterDropTarget
          ? 'border-dashed border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/35'
          : state === 'overdue'
          ? 'cursor-grab border-[var(--color-warning-border)] bg-[var(--color-warning-soft)]'
          : isFocused
          ? 'cursor-grab border-[var(--accent-primary)]/50 bg-[var(--accent-primary)]/8'
          : ch.completed
          ? 'cursor-grab opacity-75 border-[var(--border-muted)]/60 bg-[var(--surface-elevated)]/40'
          : 'cursor-grab border-[var(--border-muted)] bg-[var(--app-background)]/40 hover:bg-[var(--surface-hover)]/40'
      }`}
    >
      <div className="flex items-start gap-1.5 min-w-0">
        <button
          type="button"
          onPointerDown={handleGripPointerDown}
          onKeyDown={(e) => {
            if (e.key === 'ArrowUp' && chIdx > 0) {
              e.preventDefault();
              actionsRef.current.onMoveChapterByOffset(subjectId, ch.id, -1);
            } else if (e.key === 'ArrowDown' && chIdx < totalChapters - 1) {
              e.preventDefault();
              actionsRef.current.onMoveChapterByOffset(subjectId, ch.id, 1);
            }
          }}
          style={{ touchAction: 'none' }}
          aria-label={`Drag ${ch.title} to reorder, or use arrow keys`}
          title="Drag to reorder chapter (or use arrow keys)"
          className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded text-[var(--text-secondary)]/70 hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] cursor-grab active:cursor-grabbing select-none"
        >
          {GripIcon}
        </button>
        <input
          type="checkbox"
          checked={ch.completed}
          onPointerDown={(e) => e.stopPropagation()}
          onChange={() => void actionsRef.current.onToggleChapterCompleted(ch)}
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
              onChange={(next) => void actionsRef.current.onRateChapter(ch, next)}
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
            <button
              type="button"
              onClick={() => actionsRef.current.onFocusChapter(ch)}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-muted)] bg-[var(--surface-card)] px-2 py-1 text-[11px] font-semibold text-[var(--accent-primary)] hover:bg-[var(--accent-primary)] hover:text-[var(--accent-primary-fg)] active:scale-[0.975] transition-[colors,transform] cursor-pointer"
              title="Start focus timer for this chapter"
            >
              {PlayIcon}
              Focus
            </button>
          )}
        </div>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            aria-pressed={subEnabled}
            onClick={() => void actionsRef.current.onToggleSubchaptersEnabled(ch)}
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
            {ListTreeIcon}
          </button>
          <button
            type="button"
            onClick={() => actionsRef.current.onEditChapterDrawer(ch)}
            className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] cursor-pointer"
            aria-label={`Edit ${ch.title}`}
            title="Edit chapter"
          >
            {PencilIcon}
          </button>
          <button
            type="button"
            onClick={() => actionsRef.current.onRequestDeleteChapter(ch)}
            className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--color-error-soft)] hover:text-[var(--color-error-text)] cursor-pointer"
            aria-label={`Delete ${ch.title}`}
            title="Delete chapter"
          >
            {TrashIcon}
          </button>
        </div>
      </div>

      {subEnabled && (
        <div
          data-no-drag="true"
          onPointerDown={(e) => e.stopPropagation()}
          className="mt-0.5 ml-6 rounded-lg border border-[var(--border-muted)]/75 bg-[var(--surface-card)]/70 overflow-hidden"
        >
          <button
            type="button"
            aria-expanded={effectiveSubExpanded}
            onClick={() => actionsRef.current.onToggleSubExpanded(ch.id)}
            className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]/60 hover:text-[var(--text-primary)] transition-colors cursor-pointer"
          >
            <span className="inline-flex items-center gap-1 min-w-0">
              {effectiveSubExpanded ? ChevronDownIcon : ChevronRightIcon}
              <span className="truncate">Subchapters</span>
            </span>
            <span className="tabular-nums text-[10px] font-semibold text-[var(--text-secondary)] shrink-0">
              {subStats?.completed ?? 0}/{subStats?.total ?? 0}
            </span>
          </button>

          <SmoothCollapse open={effectiveSubExpanded} unmountWhenClosed>
            <div className="border-t border-[var(--border-muted)]/60">
              <div className="space-y-1.5 p-2">
                {subList.length === 0 ? (
                  <p className="px-1 py-1 text-[11px] text-[var(--text-secondary)]">
                    No subchapters yet. Add one below (or separate with commas).
                  </p>
                ) : (
                  <div className="space-y-1">
                    {subList.map((sc, scIdx) => {
                      const isEditingThis = editingSubchapterId === sc.id;
                      const isSubDragging = draggingSubchapterId === sc.id;
                      const isSubDropTarget = dragOverSubchapterId === sc.id && draggingSubchapterId !== sc.id;
                      return (
                        <div
                          key={sc.id}
                          data-study-subchapter-row={sc.id}
                          data-study-subchapter-chapter={ch.id}
                          className={`flex items-center gap-1 rounded-lg border px-1.5 py-1 transition-colors ${
                            isSubDragging
                              ? 'opacity-50 scale-[0.985] border-[var(--accent-primary)]/60 shadow-sm'
                              : isSubDropTarget
                              ? 'scale-[1.008] border-dashed border-[var(--accent-primary)] ring-1 ring-[var(--accent-primary)]/40'
                              : sc.completed
                              ? 'opacity-75 border-transparent bg-[var(--surface-elevated)]/40'
                              : 'border-[var(--border-muted)]/60 bg-[var(--app-background)]/45 hover:bg-[var(--surface-hover)]/40'
                          }`}
                        >
                          <button
                            type="button"
                            onPointerDown={(e) =>
                              actionsRef.current.onStartSubchapterDrag(e, ch.id, sc.id)
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'ArrowUp' && scIdx > 0) {
                                e.preventDefault();
                                actionsRef.current.onMoveSubchapterByOffset(ch, sc.id, -1);
                              } else if (e.key === 'ArrowDown' && scIdx < subList.length - 1) {
                                e.preventDefault();
                                actionsRef.current.onMoveSubchapterByOffset(ch, sc.id, 1);
                              }
                            }}
                            style={{ touchAction: 'none' }}
                            aria-label={`Drag ${sc.title} to reorder, or use arrow keys`}
                            title="Drag to reorder subchapter (or use arrow keys)"
                            className="flex h-5 w-4 shrink-0 items-center justify-center rounded text-[var(--text-secondary)]/70 hover:text-[var(--text-primary)] cursor-grab active:cursor-grabbing select-none"
                          >
                            {SubGripIcon}
                          </button>
                          <input
                            type="checkbox"
                            checked={sc.completed}
                            onChange={() => void actionsRef.current.onToggleSubchapterCompleted(ch, sc)}
                            aria-label={`Mark ${sc.title} as ${sc.completed ? 'incomplete' : 'completed'}`}
                            className="h-3.5 w-3.5 rounded border-[var(--input-border)] accent-[var(--color-success)] cursor-pointer shrink-0"
                          />
                          {isEditingThis ? (
                            <div className="flex flex-1 items-center gap-1 min-w-0">
                              <input
                                type="text"
                                autoFocus
                                value={editingSubchapterTitle}
                                onChange={(e) =>
                                  actionsRef.current.onChangeEditSubchapterTitle(e.target.value)
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    void actionsRef.current.onSaveEditSubchapter(ch);
                                  } else if (e.key === 'Escape') {
                                    e.preventDefault();
                                    actionsRef.current.onCancelEditSubchapter();
                                  }
                                }}
                                aria-label={`Rename subchapter ${sc.title}`}
                                className="h-6 flex-1 min-w-0 rounded border border-[var(--accent-primary)] bg-[var(--app-background)] px-1.5 text-xs text-[var(--text-primary)] focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => void actionsRef.current.onSaveEditSubchapter(ch)}
                                className="rounded p-1 text-[var(--color-success-text)] hover:bg-[var(--color-success-soft)] cursor-pointer"
                                aria-label="Save subchapter name"
                                title="Save"
                              >
                                {CheckIcon}
                              </button>
                              <button
                                type="button"
                                onClick={() => actionsRef.current.onCancelEditSubchapter()}
                                className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] cursor-pointer"
                                aria-label="Cancel editing subchapter"
                                title="Cancel"
                              >
                                {XIcon}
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
                                  actionsRef.current.onStartEditSubchapter(ch.id, sc.id, sc.title)
                                }
                                className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
                                aria-label={`Edit subchapter ${sc.title}`}
                                title="Edit subchapter"
                              >
                                {SmallPencilIcon}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  actionsRef.current.onRequestDeleteSubchapter(ch.id, sc)
                                }
                                className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--color-error-soft)] hover:text-[var(--color-error-text)] cursor-pointer shrink-0"
                                aria-label={`Delete subchapter ${sc.title}`}
                                title="Delete subchapter"
                              >
                                {SmallTrashIcon}
                              </button>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="flex items-center gap-1.5 pt-1">
                  <input
                    type="text"
                    value={subchapterDraft}
                    onChange={(e) =>
                      actionsRef.current.onChangeSubchapterDraft(ch.id, e.target.value)
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void actionsRef.current.onAddSubchapters(ch);
                      }
                    }}
                    placeholder="Add subchapter(s)..."
                    aria-label={`Add subchapter to ${ch.title}`}
                    className="h-7 flex-1 min-w-0 rounded-lg border border-dashed border-[var(--input-border)] bg-[var(--app-background)]/70 px-2 text-[11px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/75 focus:border-solid focus:border-[var(--accent-primary)] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={!subchapterDraft.trim()}
                    onClick={() => void actionsRef.current.onAddSubchapters(ch)}
                    className="inline-flex h-7 items-center justify-center rounded-lg border border-[var(--border-muted)] bg-[var(--surface-elevated)] px-2 text-[11px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-40 cursor-pointer shrink-0"
                    aria-label={`Add subchapter to ${ch.title}`}
                    title="Add subchapter(s)"
                  >
                    {PlusIcon}
                  </button>
                </div>
              </div>
            </div>
          </SmoothCollapse>
        </div>
      )}
    </Reorder.Item>
  );
});
