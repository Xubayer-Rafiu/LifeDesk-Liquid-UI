import type { Transition } from 'motion/react';

/**
 * Unified Apple/iOS-inspired critically damped motion system.
 * Damping ratios are tuned to ~1.0 (c = 2 * sqrt(k * m)) for crisp,
 * zero-bounce settling in 300–400ms with smooth interruption.
 */
export const EASE_APPLE: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const SPRING_CONTROL: Transition = {
  type: 'spring',
  stiffness: 460,
  damping: 43,
  mass: 1,
};

export const SPRING_SNAPPY: Transition = {
  type: 'spring',
  stiffness: 380,
  damping: 39,
  mass: 1,
};

export const SPRING_GENTLE: Transition = {
  type: 'spring',
  stiffness: 300,
  damping: 35,
  mass: 1,
};

export const SPRING_LAYOUT: Transition = {
  type: 'spring',
  stiffness: 340,
  damping: 37,
  mass: 1,
};

export const SPRING_SHEET: Transition = {
  type: 'spring',
  stiffness: 320,
  damping: 36,
  mass: 1,
};

export const PAGE_TRANSITION: Transition = {
  duration: 0.32,
  ease: EASE_APPLE,
};

export const VIEW_TRANSITION: Transition = {
  duration: 0.28,
  ease: EASE_APPLE,
};

export const BACKDROP_TRANSITION: Transition = {
  duration: 0.24,
  ease: EASE_APPLE,
};

export const PAGE_VARIANTS = {
  initial: { opacity: 0, y: 6 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -4 },
};

export const PANEL_VARIANTS = {
  initial: { opacity: 0, y: 4 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -3 },
};

export const CARD_STAGGER = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: {
      staggerChildren: 0.035,
    },
  },
};

export const CARD_ITEM = {
  hidden: { opacity: 0, y: 6 },
  show: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.32, ease: EASE_APPLE },
  },
};

export const BUTTON_TAP = { scale: 0.975 };
