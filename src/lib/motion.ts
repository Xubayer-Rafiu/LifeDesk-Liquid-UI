import type { Transition } from 'motion/react';
import {
  EASE_OPTIC,
  MODAL_VARIANTS,
  POPOVER_OPTIC_VARIANTS,
  SPRING_MODAL,
  SPRING_MORPH,
  SPRING_TACTILE,
  SPRING_WIDGET,
  TACTILE_TAP,
} from '../motion/springs';

export {
  DRAG_SPRING_CONFIG,
  DRAWER_VARIANTS,
  EASE_OPTIC,
  LIST_ITEM_VARIANTS,
  MODAL_VARIANTS,
  OPTIC_FADE_TRANSITION,
  POPOVER_OPTIC_VARIANTS,
  SPRING_MODAL,
  SPRING_MORPH,
  SPRING_TACTILE,
  SPRING_WIDGET,
  TACTILE_TAP,
  VIEW_VARIANTS,
} from '../motion/springs';

/**
 * Unified Apple/iOS-inspired motion curve preserved for deterministic FLIP
 * reordering panels (`SidebarOrderPanel`, `BottomNavOrderPanel`).
 */
export const EASE_APPLE: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const SPRING_CONTROL: Transition = SPRING_MORPH;

export const SPRING_NAV: Transition = SPRING_MORPH;

export const SPRING_POPOVER: Transition = SPRING_MODAL;

export const SPRING_SNAPPY: Transition = SPRING_TACTILE;

export const SPRING_GENTLE: Transition = SPRING_WIDGET;

export const SPRING_LAYOUT: Transition = SPRING_WIDGET;

export const SPRING_SHEET: Transition = SPRING_MODAL;

export const MICRO_TRANSITION: Transition = {
  duration: 0.14,
  ease: EASE_OPTIC,
};

export const PAGE_TRANSITION: Transition = {
  duration: 0.28,
  ease: EASE_OPTIC,
};

export const SECTION_ENTER_TRANSITION: Transition = {
  duration: 0.24,
  ease: EASE_OPTIC,
};

export const SECTION_EXIT_TRANSITION: Transition = {
  duration: 0.1,
  ease: EASE_OPTIC,
};

export const VIEW_TRANSITION: Transition = {
  duration: 0.24,
  ease: EASE_OPTIC,
};

export const VIEW_EXIT_TRANSITION: Transition = {
  duration: 0.1,
  ease: EASE_OPTIC,
};

export const BACKDROP_TRANSITION: Transition = {
  duration: 0.2,
  ease: EASE_OPTIC,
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

export const POPOVER_VARIANTS = POPOVER_OPTIC_VARIANTS;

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
    transition: { duration: 0.26, ease: EASE_OPTIC },
  },
};

export const BUTTON_TAP = TACTILE_TAP;

