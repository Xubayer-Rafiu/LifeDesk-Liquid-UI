/**
 * Pure helper utilities governing whole-widget click-and-drag intent and
 * interactive child protection inside EditableWidgetCard.
 */

export const WIDGET_DRAG_INTENT_PX = 6;

const INTERACTIVE_SELECTOR = [
  'button',
  'a',
  'input',
  'select',
  'textarea',
  'label',
  '[role="button"]',
  '[role="switch"]',
  '[role="radio"]',
  '[role="checkbox"]',
  '[role="tab"]',
  '[role="option"]',
  '[role="menuitem"]',
  '[contenteditable="true"]',
  '[data-no-drag="true"]',
  '[data-no-drag]',
].join(', ');

/**
 * Returns true if the event target is (or sits inside) an interactive control
 * that should handle clicks/inputs normally instead of initiating a widget drag.
 */
export function isInteractiveWidgetTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as { closest?: (selector: string) => unknown };
  if (typeof el.closest !== 'function') return false;
  return Boolean(el.closest(INTERACTIVE_SELECTOR));
}

/**
 * Returns true once pointer movement exceeds the drag-intent threshold so
 * quick taps and normal clicks are never misinterpreted as drags.
 */
export function hasExceededDragIntent(
  startX: number,
  startY: number,
  currentX: number,
  currentY: number,
  thresholdPx = WIDGET_DRAG_INTENT_PX
): boolean {
  const dx = currentX - startX;
  const dy = currentY - startY;
  return dx * dx + dy * dy >= thresholdPx * thresholdPx;
}
