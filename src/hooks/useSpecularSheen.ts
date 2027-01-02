import { useCallback, useEffect, useRef, useState } from 'react';
import { useMotionTemplate, useMotionValue, useReducedMotion } from 'motion/react';

export interface SpecularSheenOptions {
  /** Radius of the soft pointer-tracking specular highlight in pixels. */
  radius?: number;
  /** Disable pointer tracking (e.g., while editing or dragging). */
  disabled?: boolean;
}

/**
 * Tracks pointer position on a Liquid Glass surface using MotionValues so hover
 * sheen glides smoothly with zero React re-renders. Automatically disables on
 * touch/coarse-pointer devices and `prefers-reduced-motion` to save CPU/GPU.
 */
export function useSpecularSheen<T extends HTMLElement = HTMLDivElement>({
  radius = 220,
  disabled = false,
}: SpecularSheenOptions = {}) {
  const prefersReduced = useReducedMotion();
  const [isCoarsePointer, setIsCoarsePointer] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(pointer: coarse), (hover: none)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(pointer: coarse), (hover: none)');
    setIsCoarsePointer(mq.matches);
    const onChange = (ev: MediaQueryListEvent) => setIsCoarsePointer(ev.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const isInert = Boolean(disabled || prefersReduced || isCoarsePointer);
  const ref = useRef<T | null>(null);
  const pointerX = useMotionValue(-999);
  const pointerY = useMotionValue(-999);
  const opacity = useMotionValue(0);

  const sheenBackground = useMotionTemplate`radial-gradient(${radius}px circle at ${pointerX}px ${pointerY}px, var(--glass-sheen-color), transparent 72%)`;

  useEffect(() => {
    if (isInert) {
      opacity.set(0);
    }
    return () => {
      opacity.set(0);
    };
  }, [isInert, opacity]);

  const onPointerMove = useCallback(
    (e: React.PointerEvent<T>) => {
      if (isInert || e.pointerType === 'touch') return;
      const rect = e.currentTarget.getBoundingClientRect();
      pointerX.set(e.clientX - rect.left);
      pointerY.set(e.clientY - rect.top);
      opacity.set(1);
    },
    [isInert, pointerX, pointerY, opacity]
  );

  const onPointerEnter = useCallback(
    (e: React.PointerEvent<T>) => {
      if (isInert || e.pointerType === 'touch') return;
      const rect = e.currentTarget.getBoundingClientRect();
      pointerX.set(e.clientX - rect.left);
      pointerY.set(e.clientY - rect.top);
      opacity.set(1);
    },
    [isInert, pointerX, pointerY, opacity]
  );

  const onPointerLeave = useCallback(() => {
    opacity.set(0);
  }, [opacity]);

  return {
    ref,
    isSheenActive: !isInert,
    sheenStyle: isInert
      ? undefined
      : {
          backgroundImage: sheenBackground,
          opacity,
        },
    handlers: {
      onPointerMove,
      onPointerEnter,
      onPointerLeave,
    },
  };
}
