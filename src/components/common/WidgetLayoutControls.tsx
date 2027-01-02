import React, { useEffect, useRef, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useDragControls,
  useReducedMotion,
} from 'motion/react';
import { Check, GripVertical, Plus, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import {
  DRAG_SPRING_CONFIG,
  POPOVER_OPTIC_VARIANTS,
  SPRING_MODAL,
  SPRING_TACTILE,
  SPRING_WIDGET,
  TACTILE_TAP,
} from '../../motion/springs';
import { useSpecularSheen } from '../../hooks/useSpecularSheen';
import {
  hasExceededDragIntent,
  isInteractiveWidgetTarget,
} from '../../lib/widgetDragGuard';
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
  const { sheenStyle, handlers: sheenHandlers } = useSpecularSheen<HTMLDivElement>({
    radius: 220,
    disabled: !showAddWidgets,
  });

  return (
    <div data-layout-edit-keep="true" className="flex flex-wrap items-center gap-2 shrink-0">
      <div ref={addWidgetsWrapRef} className="relative">
        <motion.button
          type="button"
          whileTap={prefersReduced ? undefined : TACTILE_TAP}
          transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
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
        </motion.button>

        <AnimatePresence>
          {showAddWidgets && (
            <motion.div
              initial={prefersReduced ? { opacity: 0 } : POPOVER_OPTIC_VARIANTS.initial}
              animate={POPOVER_OPTIC_VARIANTS.animate}
              exit={prefersReduced ? { opacity: 0 } : POPOVER_OPTIC_VARIANTS.exit}
              transition={prefersReduced ? { duration: 0 } : SPRING_MODAL}
              {...sheenHandlers}
              className={`ld-popover fixed left-3 right-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] sm:absolute sm:bottom-auto sm:left-auto sm:right-0 sm:top-full z-40 sm:mt-2 sm:w-[22rem] overflow-hidden origin-bottom sm:origin-top-right rounded-2xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-3.5 shadow-xl transition-opacity ${
                dragSource?.from === 'available' ? 'opacity-55' : 'opacity-100'
              }`}
              role="region"
              aria-label="Available widgets"
            >
              <motion.span
                aria-hidden="true"
                style={sheenStyle}
                className="ld-specular-sheen pointer-events-none absolute inset-0 z-0 rounded-[inherit] transition-opacity duration-200"
              />
              <div className="relative z-[1]">
                <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-[var(--border-muted)]">
                  <div>
                    <h2 className="text-xs font-bold text-[var(--text-primary)]">
                      Available Widgets
                    </h2>
                    <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                      Drag a widget onto {surfaceLabel} or click Add.
                    </p>
                  </div>
                  <motion.button
                    type="button"
                    whileTap={prefersReduced ? undefined : TACTILE_TAP}
                    transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                    onClick={() => setShowAddWidgets(false)}
                    aria-label="Close Widgets"
                    className="rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
                  >
                    <X className="h-3.5 w-3.5" />
                  </motion.button>
                </div>

                {hiddenWidgets.length === 0 ? (
                  <p className="py-5 text-center text-xs text-[var(--text-secondary)]">
                    All widgets are currently displayed on {surfaceLabel}.
                  </p>
                ) : (
                  <div className="mt-2.5 max-h-[50vh] overflow-y-auto overflow-x-hidden space-y-1.5 pr-0.5">
                    <AnimatePresence mode="popLayout" initial={false}>
                      {hiddenWidgets.map((widget) => {
                        const isDraggingThis = dragSource?.id === widget.id;
                        return (
                          <motion.div
                            key={widget.id}
                            layout={prefersReduced ? false : 'position'}
                            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.97 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.95 }}
                            transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                          >
                            <div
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
                              <motion.button
                                type="button"
                                draggable={false}
                                whileTap={prefersReduced ? undefined : TACTILE_TAP}
                                transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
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
                              </motion.button>
                            </div>
                          </motion.div>
                        );
                      })}
                    </AnimatePresence>
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {isEditing ? (
        <>
          <motion.button
            type="button"
            whileTap={prefersReduced ? undefined : TACTILE_TAP}
            transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
            onClick={restoreDefaultLayout}
            className="ld-glass-control inline-flex min-h-[38px] sm:min-h-0 items-center gap-1.5 rounded-lg border border-[var(--border-muted)] bg-[var(--surface-card)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--text-primary)]/40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Restore default widget visibility and order"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Reset</span>
          </motion.button>
          <motion.button
            type="button"
            whileTap={prefersReduced ? undefined : TACTILE_TAP}
            transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
            onClick={handleSaveAndExitEdit}
            className="ld-glass-primary inline-flex min-h-[38px] sm:min-h-0 items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
          >
            <Check className="h-3.5 w-3.5" />
            Save
          </motion.button>
        </>
      ) : (
        <motion.button
          type="button"
          whileTap={prefersReduced ? undefined : TACTILE_TAP}
          transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
          onClick={handleEnterEdit}
          className="ld-glass-control inline-flex min-h-[38px] sm:min-h-0 items-center gap-1.5 rounded-lg border border-[var(--border-muted)] bg-[var(--surface-card)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--text-primary)]/40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          {customizeLabel}
        </motion.button>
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
  moveWidgetToTarget?: (sourceId: TId, targetId: TId | 'grid-end') => void;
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
  moveWidgetToTarget,
  children,
}: EditableWidgetCardProps<TId>) {
  const prefersReduced = useReducedMotion();
  const dragControls = useDragControls();
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [isPointerDragging, setIsPointerDragging] = useState(false);
  const dragIntentCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      dragIntentCleanupRef.current?.();
      dragIntentCleanupRef.current = null;
    };
  }, []);

  const isBeingDragged = isPointerDragging || dragSource?.id === id;
  const isDropTarget =
    dragOverTarget === id && !isPointerDragging && (dragSource === null || dragSource.id !== id);

  const findHoveredWidgetTarget = (clientX: number, clientY: number): TId | null => {
    const parent = cardRef.current?.parentElement;
    if (!parent) return null;
    const siblings = parent.querySelectorAll<HTMLElement>('[data-widget-card-id]');
    for (const el of siblings) {
      const siblingId = el.getAttribute('data-widget-card-id') as TId | null;
      if (!siblingId || siblingId === id) continue;
      const rect = el.getBoundingClientRect();
      if (
        clientX >= rect.left &&
        clientX <= rect.right &&
        clientY >= rect.top &&
        clientY <= rect.bottom
      ) {
        return siblingId;
      }
    }
    return null;
  };

  const handleCardPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isEditing || prefersReduced || e.button !== 0) return;
    // Ignore interactive children (buttons, links, inputs, selects, toggles, 12H/24H, hide X, etc.)
    if (isInteractiveWidgetTarget(e.target)) return;

    dragIntentCleanupRef.current?.();
    const startEvent = e.nativeEvent;
    const startX = e.clientX;
    const startY = e.clientY;
    let started = false;

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (dragIntentCleanupRef.current === cleanup) {
        dragIntentCleanupRef.current = null;
      }
    };

    const onMove = (moveEvent: PointerEvent) => {
      if (started) return;
      if (hasExceededDragIntent(startX, startY, moveEvent.clientX, moveEvent.clientY)) {
        started = true;
        cleanup();
        dragControls.start(startEvent);
      }
    };

    const onUp = () => {
      cleanup();
    };

    dragIntentCleanupRef.current = cleanup;
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onUp, { passive: true });
    window.addEventListener('pointercancel', onUp, { passive: true });
  };

  return (
    <motion.div
      ref={cardRef}
      data-layout-edit-keep="true"
      data-widget-card-id={id}
      tabIndex={isEditing ? 0 : undefined}
      aria-label={isEditing ? `${label} widget. Drag anywhere on card or press Arrow Up/Down to reorder.` : undefined}
      layout={prefersReduced || !isEditing || isPointerDragging ? false : 'position'}
      transition={prefersReduced ? { duration: 0 } : SPRING_WIDGET}
      drag={isEditing && !prefersReduced}
      dragControls={dragControls}
      dragListener={false}
      dragSnapToOrigin
      dragElastic={DRAG_SPRING_CONFIG.dragElastic}
      dragMomentum={DRAG_SPRING_CONFIG.dragMomentum}
      dragTransition={DRAG_SPRING_CONFIG.dragTransition}
      whileDrag={
        prefersReduced
          ? undefined
          : {
              scale: 1.03,
              zIndex: 30,
              boxShadow: 'inset 0 1px 0 var(--glass-highlight), var(--glass-shadow)',
            }
      }
      onPointerDown={handleCardPointerDown}
      onKeyDown={(e) => {
        if (!isEditing || e.target !== e.currentTarget) return;
        if (e.key === 'ArrowUp' && index > 0) {
          e.preventDefault();
          moveWidgetByOffset(id, -1);
        } else if (e.key === 'ArrowDown' && index < totalCount - 1) {
          e.preventDefault();
          moveWidgetByOffset(id, 1);
        }
      }}
      onDragStart={(e, info) => {
        if ('dataTransfer' in (e as object)) {
          const de = e as unknown as React.DragEvent<HTMLDivElement>;
          if (!isEditing) {
            de.preventDefault();
            return;
          }
          beginDrag(de, id, 'grid');
          return;
        }
        if (info) {
          setIsPointerDragging(true);
        }
      }}
      onDrag={(_e, info) => {
        if (!isEditing || !isPointerDragging) return;
        const hovered = findHoveredWidgetTarget(info.point.x, info.point.y);
        if (hovered !== dragOverTarget) {
          setDragOverTarget(hovered);
        }
      }}
      onDragEnd={(_e, info) => {
        if (isPointerDragging) {
          setIsPointerDragging(false);
          const targetId = findHoveredWidgetTarget(info.point.x, info.point.y);
          setDragOverTarget(null);
          if (targetId && targetId !== id) {
            if (moveWidgetToTarget) {
              moveWidgetToTarget(id, targetId);
            } else {
              const parent = cardRef.current?.parentElement;
              const order = parent
                ? Array.from(parent.querySelectorAll<HTMLElement>('[data-widget-card-id]')).map(
                    (el) => el.getAttribute('data-widget-card-id')
                  )
                : [];
              const targetIdx = order.indexOf(targetId);
              if (targetIdx !== -1 && targetIdx !== index) {
                moveWidgetByOffset(id, targetIdx > index ? 1 : -1);
              }
            }
          }
        }
        clearDragState();
      }}
      animate={
        isEditing && !isPointerDragging
          ? {
              scale: isBeingDragged ? 0.96 : 0.985,
              opacity: isBeingDragged ? 0.72 : 1,
            }
          : undefined
      }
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
      className={`relative flex flex-col min-w-0 rounded-[14px] focus-visible:outline-2 focus-visible:outline-[var(--accent-primary)] ${
        isFullWidth ? 'md:col-span-2' : ''
      } ${isEditing ? 'cursor-grab active:cursor-grabbing select-none' : ''}`}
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

          <motion.button
            type="button"
            data-no-drag="true"
            draggable={false}
            whileTap={prefersReduced ? undefined : TACTILE_TAP}
            transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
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
          </motion.button>
        </>
      )}

      <div className="flex flex-1 flex-col min-w-0">
        {children}
      </div>
    </motion.div>
  );
}

