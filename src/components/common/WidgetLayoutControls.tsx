import React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Check, GripVertical, Plus, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import { POPOVER_VARIANTS, SPRING_LAYOUT, SPRING_POPOVER } from '../../lib/motion';
import type { WidgetConfigBase, WidgetDragSource } from '../../hooks/useWidgetLayout';

interface WidgetToolbarProps<TId extends string, TItem extends WidgetConfigBase<TId>> {
  surfaceLabel: string;
  customizeLabel: string;
  hiddenWidgets: TItem[];
  isEditing: boolean;
  setIsEditing: (editing: boolean) => void;
  showAddWidgets: boolean;
  setShowAddWidgets: React.Dispatch<React.SetStateAction<boolean>>;
  addWidgetsWrapRef: React.RefObject<HTMLDivElement | null>;
  dragSource: WidgetDragSource<TId> | null;
  beginDrag: (e: React.DragEvent, id: TId, from: 'grid' | 'available') => void;
  clearDragState: () => void;
  showWidget: (id: TId) => void;
  restoreDefaultLayout: () => void;
  handleEnterEdit: () => void;
  handleSaveAndExitEdit: () => void;
}

export function WidgetLayoutToolbar<TId extends string, TItem extends WidgetConfigBase<TId>>({
  surfaceLabel,
  customizeLabel,
  hiddenWidgets,
  isEditing,
  setIsEditing,
  showAddWidgets,
  setShowAddWidgets,
  addWidgetsWrapRef,
  dragSource,
  beginDrag,
  clearDragState,
  showWidget,
  restoreDefaultLayout,
  handleEnterEdit,
  handleSaveAndExitEdit,
}: WidgetToolbarProps<TId, TItem>) {
  const prefersReduced = useReducedMotion();

  return (
    <div data-layout-edit-keep="true" className="flex flex-wrap items-center gap-2 shrink-0">
      <div ref={addWidgetsWrapRef} className="relative">
        <button
          type="button"
          aria-expanded={showAddWidgets}
          onClick={() => {
            if (!isEditing) setIsEditing(true);
            setShowAddWidgets((v) => !v);
          }}
          className={`ld-glass-control inline-flex min-h-[38px] sm:min-h-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            showAddWidgets
              ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/10 text-[var(--accent-primary)]'
              : 'border-[var(--border-muted)] bg-[var(--surface-card)] text-[var(--text-primary)] hover:border-[var(--accent-primary)]/50'
          }`}
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Widgets</span>
        </button>

        <AnimatePresence>
          {showAddWidgets && (
            <motion.div
              initial={prefersReduced ? { opacity: 0 } : POPOVER_VARIANTS.initial}
              animate={POPOVER_VARIANTS.animate}
              exit={prefersReduced ? { opacity: 0 } : POPOVER_VARIANTS.exit}
              transition={prefersReduced ? { duration: 0 } : SPRING_POPOVER}
              className={`ld-popover fixed left-3 right-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] sm:absolute sm:bottom-auto sm:left-auto sm:right-0 sm:top-full z-40 sm:mt-2 sm:w-[22rem] origin-bottom sm:origin-top-right rounded-2xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-3.5 shadow-xl transition-opacity ${
                dragSource?.from === 'available' ? 'opacity-55' : 'opacity-100'
              }`}
              role="region"
              aria-label="Available widgets"
            >
              <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-[var(--border-muted)]">
                <div>
                  <h2 className="text-xs font-bold text-[var(--text-primary)]">
                    Available Widgets
                  </h2>
                  <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                    Drag a widget onto {surfaceLabel} or click Add.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddWidgets(false)}
                  aria-label="Close Widgets"
                  className="rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              {hiddenWidgets.length === 0 ? (
                <p className="py-5 text-center text-xs text-[var(--text-secondary)]">
                  All widgets are currently displayed on {surfaceLabel}.
                </p>
              ) : (
                <div className="mt-2.5 max-h-[50vh] overflow-y-auto space-y-1.5 pr-0.5">
                  {hiddenWidgets.map((widget) => {
                    const isDraggingThis = dragSource?.id === widget.id;
                    return (
                      <div
                        key={widget.id}
                        draggable
                        onDragStart={(e) => beginDrag(e, widget.id, 'available')}
                        onDragEnd={clearDragState}
                        className={`flex items-center gap-2.5 rounded-xl border px-2.5 py-2 transition-colors cursor-grab active:cursor-grabbing select-none ${
                          isDraggingThis
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/10 opacity-60'
                            : 'border-[var(--border-muted)] bg-[var(--surface-elevated)]/60 hover:border-[var(--accent-primary)]/50'
                        }`}
                      >
                        <GripVertical className="h-4 w-4 text-[var(--text-secondary)] shrink-0" />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                            {widget.label}
                          </div>
                          {widget.description && (
                            <div className="text-[11px] text-[var(--text-secondary)] truncate">
                              {widget.description}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          draggable={false}
                          onPointerDown={(e) => e.stopPropagation()}
                          onDragStart={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                          }}
                          onClick={() => showWidget(widget.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-primary)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] transition-colors cursor-pointer shrink-0"
                        >
                          <Plus className="h-3 w-3" />
                          Add
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {isEditing ? (
        <>
          <button
            type="button"
            onClick={restoreDefaultLayout}
            className="ld-glass-control inline-flex min-h-[38px] sm:min-h-0 items-center gap-1.5 rounded-lg border border-[var(--border-muted)] bg-[var(--surface-card)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--text-primary)]/40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Restore default widget visibility and order"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Reset</span>
          </button>
          <button
            type="button"
            onClick={handleSaveAndExitEdit}
            className="ld-glass-primary inline-flex min-h-[38px] sm:min-h-0 items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
          >
            <Check className="h-3.5 w-3.5" />
            Save
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={handleEnterEdit}
          className="ld-glass-control inline-flex min-h-[38px] sm:min-h-0 items-center gap-1.5 rounded-lg border border-[var(--border-muted)] bg-[var(--surface-card)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--text-primary)]/40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          {customizeLabel}
        </button>
      )}
    </div>
  );
}

interface EditableWidgetCardProps<TId extends string> {
  id: TId;
  label: string;
  surfaceLabel: string;
  index: number;
  totalCount: number;
  isFullWidth?: boolean;
  isEditing: boolean;
  dragSource: WidgetDragSource<TId> | null;
  dragOverTarget: TId | 'grid-end' | null;
  dragSourceRef: React.RefObject<WidgetDragSource<TId> | null>;
  setDragOverTarget: (target: TId | 'grid-end' | null) => void;
  beginDrag: (e: React.DragEvent, id: TId, from: 'grid' | 'available') => void;
  clearDragState: () => void;
  handleDropOnTarget: (e: React.DragEvent, targetId: TId | 'grid-end') => void;
  hideWidget: (id: TId) => void;
  moveWidgetByOffset: (id: TId, delta: -1 | 1) => void;
  children: React.ReactNode;
}

export function EditableWidgetCard<TId extends string>({
  id,
  label,
  surfaceLabel,
  index,
  totalCount,
  isFullWidth = false,
  isEditing,
  dragSource,
  dragOverTarget,
  dragSourceRef,
  setDragOverTarget,
  beginDrag,
  clearDragState,
  handleDropOnTarget,
  hideWidget,
  moveWidgetByOffset,
  children,
}: EditableWidgetCardProps<TId>) {
  const prefersReduced = useReducedMotion();
  const isBeingDragged = dragSource?.id === id;
  const isDropTarget =
    dragOverTarget === id && dragSource !== null && dragSource.id !== id;

  return (
    <motion.div
      data-layout-edit-keep="true"
      layout={prefersReduced || !isEditing ? false : 'position'}
      transition={prefersReduced ? { duration: 0 } : SPRING_LAYOUT}
      animate={
        isEditing
          ? {
              scale: isBeingDragged ? 0.955 : 0.975,
              opacity: isBeingDragged ? 0.45 : 1,
            }
          : undefined
      }
      draggable={isEditing}
      onDragStart={(e) => {
        const de = e as unknown as React.DragEvent<HTMLDivElement>;
        if (!isEditing) {
          de.preventDefault();
          return;
        }
        beginDrag(de, id, 'grid');
      }}
      onDragOver={(e) => {
        if (!isEditing || !dragSourceRef.current) return;
        if (dragSourceRef.current.id === id) return;
        e.preventDefault();
        e.dataTransfer.dropEffect =
          dragSourceRef.current.from === 'available' ? 'copy' : 'move';
        if (dragOverTarget !== id) setDragOverTarget(id);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          if (dragOverTarget === id) setDragOverTarget(null);
        }
      }}
      onDrop={(e) => {
        if (!isEditing) return;
        handleDropOnTarget(e, id);
      }}
      onDragEnd={clearDragState}
      className={`relative flex flex-col min-w-0 ${
        isFullWidth ? 'md:col-span-2' : ''
      } ${isEditing ? 'cursor-grab active:cursor-grabbing' : ''}`}
    >
      {isEditing && (
        <>
          <div
            className={`pointer-events-none absolute inset-0 z-10 rounded-[14px] transition-colors duration-150 ${
              isDropTarget
                ? 'ring-2 ring-[var(--accent-primary)] bg-[var(--accent-primary)]/8 border-2 border-dashed border-[var(--accent-primary)]'
                : 'border-2 border-dashed border-[var(--accent-primary)]/35'
            }`}
          />

          <div
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'ArrowUp' && index > 0) {
                e.preventDefault();
                moveWidgetByOffset(id, -1);
              } else if (e.key === 'ArrowDown' && index < totalCount - 1) {
                e.preventDefault();
                moveWidgetByOffset(id, 1);
              }
            }}
            aria-label={`Drag ${label} to reorder, or use Arrow Up and Arrow Down keys`}
            title="Drag to reorder (or press Arrow Up/Down)"
            className="absolute -top-2.5 left-3 z-20 inline-flex max-w-[calc(100%-3rem)] items-center gap-1 rounded-full border border-[var(--border-muted)] bg-[var(--surface-card)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)] shadow-sm hover:text-[var(--text-primary)] cursor-grab active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-[var(--accent-primary)]"
          >
            <GripVertical className="h-3 w-3 shrink-0" />
            <span className="truncate">{label}</span>
          </div>

          <button
            type="button"
            draggable={false}
            onPointerDown={(e) => e.stopPropagation()}
            onDragStart={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            onClick={(e) => {
              e.stopPropagation();
              hideWidget(id);
            }}
            aria-label={`Hide ${label} from ${surfaceLabel}`}
            title={`Hide ${label} (data is kept)`}
            className="absolute -top-2.5 -right-2.5 z-20 flex h-7 w-7 items-center justify-center rounded-full bg-[var(--color-error)] text-[var(--color-error-fg)] shadow-md ring-2 ring-[var(--surface-card)] hover:opacity-90 transition-opacity cursor-pointer"
          >
            <X className="h-3.5 w-3.5 stroke-[2.5]" />
          </button>
        </>
      )}

      <div className={`flex flex-1 flex-col min-w-0 ${isEditing ? 'pointer-events-none select-none' : ''}`}>
        {children}
      </div>
    </motion.div>
  );
}
