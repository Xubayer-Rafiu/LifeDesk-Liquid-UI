import type { Transition } from 'motion/react';

/**
 * Centralized Framer Motion physics presets for LifeDesk Liquid Glass UI.
 * All springs are tuned for crisp settling, smooth interruption, and zero
 * sluggishness under rapid navigation or widget drags.
 */

/** Shared-element morphs: tab bars, dock pills, segmented controls. */
export const SPRING_MORPH: Transition = {
  type: 'spring',
  stiffness: 420,
  damping: 34,
  mass: 0.85,
};

/** Movable dashboard widgets, cards, and layout panels. */
export const SPRING_WIDGET: Transition = {
  type: 'spring',
  stiffness: 320,
  damping: 28,
  mass: 1,
};

/** Sheets, modals, popovers, and slide-over drawers. */
export const SPRING_MODAL: Transition = {
  type: 'spring',
  stiffness: 380,
  damping: 30,
  mass: 0.9,
};

/** Buttons, toggles, slider thumbs, and micro-press interactions. */
export const SPRING_TACTILE: Transition = {
  type: 'spring',
  stiffness: 550,
  damping: 26,
  mass: 0.6,
};

/** Optical easing curve for opacity fades and non-spring reveals. */
export const EASE_OPTIC: [number, number, number, number] = [0.32, 0.72, 0, 1];

/** Shared tactile press scale for buttons, chips, and icon controls. */
export const TACTILE_TAP = { scale: 0.95 };

/** Shared spring-physics drag configuration for movable widgets and panels. */
export const DRAG_SPRING_CONFIG = {
  dragElastic: 0.14,
  dragMomentum: false,
  dragTransition: {
    bounceStiffness: 340,
    bounceDamping: 26,
  },
} as const;

export const MODAL_VARIANTS = {
  initial: { opacity: 0, y: 12, scale: 0.97 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, y: 8, scale: 0.98 },
};

export const DRAWER_VARIANTS = {
  initial: { opacity: 0.92, x: '100%' },
  animate: { opacity: 1, x: 0 },
  exit: { opacity: 0.92, x: '100%' },
};

export const POPOVER_OPTIC_VARIANTS = {
  initial: { opacity: 0, y: -4, scale: 0.97 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, y: -3, scale: 0.985 },
};

export const VIEW_VARIANTS = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -4 },
};

export const LIST_ITEM_VARIANTS = {
  initial: { opacity: 0, y: 6, scale: 0.985 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, y: -4, scale: 0.985 },
};

export const OPTIC_FADE_TRANSITION: Transition = {
  duration: 0.2,
  ease: EASE_OPTIC,
};
