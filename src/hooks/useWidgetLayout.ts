import React, { useEffect, useMemo, useRef, useState } from 'react';

export interface WidgetConfigBase<TId extends string = string> {
  id: TId;
  label: string;
  description?: string;
  enabled: boolean;
}

export interface WidgetDragSource<TId extends string = string> {
  id: TId;
  from: 'grid' | 'available';
}

interface UseWidgetLayoutOptions<TId extends string, TItem extends WidgetConfigBase<TId>> {
  widgets: TItem[];
  defaultWidgets: TItem[];
  onChangeWidgets: (next: TItem[]) => void;
  dragMimeType?: string;
}

export function isCustomizeLayoutProtectedTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return true;
  if (target.closest('.ld-sidebar, .ld-mobile-drawer, .ld-bottom-nav, .ld-topbar')) {
    return true;
  }
  if (
    target.closest(
      '[data-layout-edit-keep="true"], button, a, input, select, textarea, label, [role="button"], [role="switch"], [role="tab"], [role="radio"], [role="checkbox"], [role="option"], [role="menuitem"], [role="dialog"], [role="region"], [contenteditable="true"], [draggable="true"], .ld-popover, .ld-modal-surface, .ld-drawer-surface'
    )
  ) {
    return true;
  }
  return false;
}

/**
 * Shared widget-management hook powering both Dashboard and Money Management.
 * Handles inline edit mode, visibility toggling (without deleting underlying data),
 * drag-and-drop reordering, dragging hidden widgets onto the grid, and keyboard reordering.
 */
export function useWidgetLayout<TId extends string, TItem extends WidgetConfigBase<TId>>({
  widgets,
  defaultWidgets,
  onChangeWidgets,
  dragMimeType = 'application/x-lifedesk-widget',
}: UseWidgetLayoutOptions<TId, TItem>) {
  const [layoutSavedToast, setLayoutSavedToast] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [showAddWidgets, setShowAddWidgets] = useState(false);
  const [dragSource, setDragSource] = useState<WidgetDragSource<TId> | null>(null);
  const [dragOverTarget, setDragOverTarget] = useState<TId | 'grid-end' | null>(null);
  const dragSourceRef = useRef<WidgetDragSource<TId> | null>(null);
  const addWidgetsWrapRef = useRef<HTMLDivElement | null>(null);
  const layoutToastTimerRef = useRef<number | null>(null);
  const suppressNextEmptyClickRef = useRef(false);
  const saveAndExitRef = useRef<() => void>(() => {});

  useEffect(() => {
    dragSourceRef.current = dragSource;
  }, [dragSource]);

  useEffect(() => {
    return () => {
      if (layoutToastTimerRef.current !== null) {
        window.clearTimeout(layoutToastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!showAddWidgets) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (
        addWidgetsWrapRef.current &&
        !addWidgetsWrapRef.current.contains(e.target as Node)
      ) {
        suppressNextEmptyClickRef.current = true;
        setShowAddWidgets(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowAddWidgets(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showAddWidgets]);

  useEffect(() => {
    if (!isEditing) {
      suppressNextEmptyClickRef.current = false;
      return;
    }
    const handleDocumentClick = (e: MouseEvent) => {
      if (suppressNextEmptyClickRef.current) {
        suppressNextEmptyClickRef.current = false;
        return;
      }
      if (e.defaultPrevented || dragSourceRef.current !== null) return;
      const selection = window.getSelection?.()?.toString();
      if (selection && selection.length > 0) return;
      if (isCustomizeLayoutProtectedTarget(e.target)) return;
      saveAndExitRef.current();
    };
    const handleDragStartMark = () => {
      suppressNextEmptyClickRef.current = true;
    };
    const handleDragEndClear = () => {
      window.requestAnimationFrame(() => {
        suppressNextEmptyClickRef.current = false;
      });
    };
    document.addEventListener('click', handleDocumentClick);
    document.addEventListener('dragstart', handleDragStartMark);
    document.addEventListener('dragend', handleDragEndClear);
    return () => {
      document.removeEventListener('click', handleDocumentClick);
      document.removeEventListener('dragstart', handleDragStartMark);
      document.removeEventListener('dragend', handleDragEndClear);
    };
  }, [isEditing]);

  const enabledWidgets = useMemo(
    () => widgets.filter((w) => w.enabled),
    [widgets]
  );
  const hiddenWidgets = useMemo(
    () => widgets.filter((w) => !w.enabled),
    [widgets]
  );

  const hideWidget = (id: TId) => {
    onChangeWidgets(
      widgets.map((w) => (w.id === id ? { ...w, enabled: false } : w))
    );
  };

  const showWidget = (id: TId, targetId?: TId | 'grid-end') => {
    const source = widgets.find((w) => w.id === id);
    if (!source) return;
    const remaining = widgets.filter((w) => w.id !== id);
    const enabledItem = { ...source, enabled: true };
    if (!targetId || targetId === 'grid-end') {
      remaining.push(enabledItem);
    } else {
      const targetIdx = remaining.findIndex((w) => w.id === targetId);
      if (targetIdx === -1) {
        remaining.push(enabledItem);
      } else {
        remaining.splice(targetIdx, 0, enabledItem);
      }
    }
    onChangeWidgets(remaining);
  };

  const moveWidgetToTarget = (sourceId: TId, targetId: TId | 'grid-end') => {
    const sourceIdx = widgets.findIndex((w) => w.id === sourceId);
    if (sourceIdx === -1) return;
    const source = widgets[sourceIdx];
    const remaining = widgets.filter((w) => w.id !== sourceId);
    const moved = { ...source, enabled: true };

    if (targetId === 'grid-end') {
      remaining.push(moved);
      onChangeWidgets(remaining);
      return;
    }

    if (sourceId === targetId) return;
    const originalTargetIdx = widgets.findIndex((w) => w.id === targetId);
    const targetIdxInRemaining = remaining.findIndex((w) => w.id === targetId);
    if (targetIdxInRemaining === -1) {
      remaining.push(moved);
    } else {
      const insertAfter = source.enabled && sourceIdx < originalTargetIdx;
      remaining.splice(insertAfter ? targetIdxInRemaining + 1 : targetIdxInRemaining, 0, moved);
    }
    onChangeWidgets(remaining);
  };

  const moveWidgetByOffset = (id: TId, delta: -1 | 1) => {
    const visibleIds = enabledWidgets.map((w) => w.id);
    const pos = visibleIds.indexOf(id);
    const nextPos = pos + delta;
    if (pos === -1 || nextPos < 0 || nextPos >= visibleIds.length) return;
    moveWidgetToTarget(id, visibleIds[nextPos]);
  };

  const restoreDefaultLayout = () => {
    onChangeWidgets(defaultWidgets.map((w) => ({ ...w })));
  };

  const handleEnterEdit = () => {
    setIsEditing(true);
    setLayoutSavedToast(false);
  };

  const handleSaveAndExitEdit = () => {
    onChangeWidgets(widgets);
    setIsEditing(false);
    setShowAddWidgets(false);
    setDragSource(null);
    setDragOverTarget(null);
    setLayoutSavedToast(true);
    if (layoutToastTimerRef.current !== null) {
      window.clearTimeout(layoutToastTimerRef.current);
    }
    layoutToastTimerRef.current = window.setTimeout(() => {
      setLayoutSavedToast(false);
    }, 2500);
  };

  saveAndExitRef.current = handleSaveAndExitEdit;

  const clearDragState = () => {
    setDragSource(null);
    setDragOverTarget(null);
    dragSourceRef.current = null;
  };

  const beginDrag = (e: React.DragEvent, id: TId, from: 'grid' | 'available') => {
    const payload: WidgetDragSource<TId> = { id, from };
    dragSourceRef.current = payload;
    setDragSource(payload);
    e.dataTransfer.effectAllowed = from === 'available' ? 'copyMove' : 'move';
    e.dataTransfer.setData(dragMimeType, id);
    e.dataTransfer.setData('text/plain', id);
  };

  const readDraggedWidgetId = (e: React.DragEvent): TId | null => {
    const fromState = dragSourceRef.current?.id;
    if (fromState) return fromState;
    const raw =
      e.dataTransfer.getData(dragMimeType) ||
      e.dataTransfer.getData('text/plain');
    if (widgets.some((w) => w.id === raw)) {
      return raw as TId;
    }
    return null;
  };

  const handleDropOnTarget = (e: React.DragEvent, targetId: TId | 'grid-end') => {
    e.preventDefault();
    e.stopPropagation();
    const sourceId = readDraggedWidgetId(e);
    if (sourceId) {
      const fromAvailable = dragSourceRef.current?.from === 'available';
      if (fromAvailable) {
        showWidget(sourceId, targetId);
      } else {
        moveWidgetToTarget(sourceId, targetId);
      }
    }
    clearDragState();
  };

  return {
    enabledWidgets,
    hiddenWidgets,
    isEditing,
    setIsEditing,
    showAddWidgets,
    setShowAddWidgets,
    layoutSavedToast,
    dragSource,
    dragOverTarget,
    setDragOverTarget,
    dragSourceRef,
    addWidgetsWrapRef,
    hideWidget,
    showWidget,
    moveWidgetToTarget,
    moveWidgetByOffset,
    restoreDefaultLayout,
    handleEnterEdit,
    handleSaveAndExitEdit,
    clearDragState,
    beginDrag,
    handleDropOnTarget,
  };
}
