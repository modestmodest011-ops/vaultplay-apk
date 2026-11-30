import type {Transition} from 'motion/react';

export const IOS_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const IOS_SPRING: Transition = {
  type: 'spring',
  stiffness: 420,
  damping: 36,
  mass: 0.8,
};

export const IOS_SHEET_SPRING: Transition = {
  type: 'spring',
  stiffness: 380,
  damping: 34,
  mass: 0.85,
};

export const IOS_TAB_PILL_SPRING: Transition = {
  type: 'spring',
  stiffness: 480,
  damping: 36,
  mass: 0.72,
};

export const IOS_VIEW_TRANSITION: Transition = {
  duration: 0.24,
  ease: IOS_EASE,
};
