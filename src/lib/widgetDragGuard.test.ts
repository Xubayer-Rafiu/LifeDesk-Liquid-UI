import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  WIDGET_DRAG_INTENT_PX,
  hasExceededDragIntent,
  isInteractiveWidgetTarget,
} from './widgetDragGuard';

function makeTarget(matches: string[] = []): EventTarget {
  return {
    closest(selector: string) {
      const tokens = selector.split(',').map((s) => s.trim());
      return matches.some((m) => tokens.includes(m)) ? {} : null;
    },
  } as unknown as EventTarget;
}

describe('widgetDragGuard', () => {
  it('treats interactive controls and data-no-drag elements as non-draggable targets', () => {
    for (const selector of [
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
    ]) {
      assert.equal(
        isInteractiveWidgetTarget(makeTarget([selector])),
        true,
        `expected ${selector} to block widget drag`
      );
    }
  });

  it('allows dragging on plain card surface targets and safely handles null/non-elements', () => {
    assert.equal(isInteractiveWidgetTarget(makeTarget([])), false);
    assert.equal(isInteractiveWidgetTarget(null), false);
    assert.equal(isInteractiveWidgetTarget({} as EventTarget), false);
  });

  it('enforces the drag-intent threshold so normal clicks do not start drags', () => {
    assert.equal(WIDGET_DRAG_INTENT_PX, 6);
    assert.equal(hasExceededDragIntent(100, 100, 100, 100), false);
    assert.equal(hasExceededDragIntent(100, 100, 103, 104), false); // 5px Euclidean < 6px
    assert.equal(hasExceededDragIntent(100, 100, 106, 100), true); // 6px horizontal
    assert.equal(hasExceededDragIntent(100, 100, 100, 94), true); // 6px vertical
    assert.equal(hasExceededDragIntent(100, 100, 105, 105), true); // ~7.07px diagonal
  });

  it('respects custom threshold overrides', () => {
    assert.equal(hasExceededDragIntent(0, 0, 9, 0, 10), false);
    assert.equal(hasExceededDragIntent(0, 0, 10, 0, 10), true);
  });
});
