import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { animate, motion, useMotionValue, useReducedMotion } from 'motion/react';
import { SPRING_MORPH } from '../../motion/springs';

interface SidebarActivePillProps {
  /** Container element that holds the pill and serves as its positioning parent. */
  containerRef: React.RefObject<HTMLElement | null>;
  /** Optional scrollable <nav> inside the container so scroll offsets and clipping stay accurate. */
  scrollContainerRef?: React.RefObject<HTMLElement | null>;
  /** Key identifying the currently active item (e.g. route). */
  activeKey: string;
  /** CSS selector matching the active button inside containerRef. */
  activeSelector?: string;
  /** Horizontal inset class matching the nav button horizontal padding (e.g. 'inset-x-2.5'). */
  insetClass?: string;
  /** Re-measure trigger when item order or sidebar width mode changes. */
  layoutSignature?: string;
  /** Additional className for material styling. */
  className?: string;
}

/**
 * Single persistent, GPU-composited sliding indicator for sidebar navigation.
 * Moves smoothly via translate3d(0, y, 0) using the shared SPRING_NAV spring,
 * glides cleanly across scrollable nav items and footer buttons (like Settings),
 * stays zoom-independent via offsetTop accumulation, and resizes in lockstep
 * with sidebar collapse/expand width transitions.
 */
export const SidebarActivePill: React.FC<SidebarActivePillProps> = ({
  containerRef,
  scrollContainerRef,
  activeKey,
  activeSelector = '[data-sidebar-active="true"]',
  insetClass = 'inset-x-2.5',
  layoutSignature = '',
  className = '',
}) => {
  const prefersReduced = useReducedMotion();
  const y = useMotionValue(0);
  const height = useMotionValue(36);
  const opacity = useMotionValue(0);
  const clipPath = useMotionValue('inset(0px 0px 0px 0px round 8px)');
  const lastMeasuredYRef = useRef<number | null>(null);
  const hasMeasuredRef = useRef(false);
  const activeKeyRef = useRef(activeKey);
  const activeControlsRef = useRef<ReturnType<typeof animate> | null>(null);
  const heightControlsRef = useRef<ReturnType<typeof animate> | null>(null);

  const measureAndApply = (allowAnimate: boolean, fromResize = false) => {
    const container = containerRef.current;
    if (!container) return;

    const target = container.querySelector<HTMLElement>(activeSelector);
    if (!target) {
      opacity.set(0);
      lastMeasuredYRef.current = null;
      return;
    }

    // Accumulate offsetTop up to containerRef so measurements stay exact under CSS zoom.
    let offsetY = 0;
    let node: HTMLElement | null = target;
    while (node && node !== container) {
      offsetY += node.offsetTop;
      node = node.offsetParent as HTMLElement | null;
    }

    const scrollEl = scrollContainerRef?.current ?? null;
    const isInsideScroll = Boolean(scrollEl && scrollEl.contains(target));

    let nextClip = 'inset(0px 0px 0px 0px round 8px)';
    let nextOpacity = 1;
    const targetH = target.offsetHeight || 36;

    if (scrollEl && isInsideScroll) {
      offsetY -= scrollEl.scrollTop;

      // Measure scroll viewport top relative to containerRef via offsetTop as well.
      let navTop = 0;
      let sNode: HTMLElement | null = scrollEl;
      while (sNode && sNode !== container) {
        navTop += sNode.offsetTop;
        sNode = sNode.offsetParent as HTMLElement | null;
      }
      const navBottom = navTop + scrollEl.clientHeight;
      const pillBottom = offsetY + targetH;

      const clipTop = Math.max(0, navTop - offsetY);
      const clipBottom = Math.max(0, pillBottom - navBottom);

      if (clipTop >= targetH || clipBottom >= targetH) {
        nextOpacity = 0;
      } else if (clipTop > 0 || clipBottom > 0) {
        nextClip = `inset(${clipTop}px 0px ${clipBottom}px 0px round 8px)`;
      }
    }

    // During sidebar width transitions ResizeObserver fires every frame while Y is unchanged;
    // skip stopping an in-flight spring so route-switch + collapse animations stay fluid.
    if (fromResize && lastMeasuredYRef.current !== null && Math.abs(lastMeasuredYRef.current - offsetY) < 0.5) {
      clipPath.set(nextClip);
      opacity.set(nextOpacity);
      return;
    }

    lastMeasuredYRef.current = offsetY;
    clipPath.set(nextClip);

    const shouldSpring = allowAnimate && hasMeasuredRef.current && !prefersReduced;
    if (shouldSpring) {
      activeControlsRef.current?.stop();
      heightControlsRef.current?.stop();
      activeControlsRef.current = animate(y, offsetY, SPRING_MORPH);
      if (Math.abs(height.get() - targetH) > 0.5) {
        heightControlsRef.current = animate(height, targetH, SPRING_MORPH);
      } else {
        height.set(targetH);
      }
      opacity.set(nextOpacity);
    } else {
      activeControlsRef.current?.stop();
      heightControlsRef.current?.stop();
      y.set(offsetY);
      height.set(targetH);
      opacity.set(nextOpacity);
    }

    hasMeasuredRef.current = true;
  };

  useLayoutEffect(() => {
    const keyChanged = activeKeyRef.current !== activeKey;
    activeKeyRef.current = activeKey;
    measureAndApply(keyChanged || hasMeasuredRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeKey, layoutSignature, prefersReduced]);

  useEffect(() => {
    const container = containerRef.current;
    const scrollEl = scrollContainerRef?.current ?? null;
    if (!container) return;

    const handleScroll = () => measureAndApply(false);
    const handleResize = () => measureAndApply(false, true);

    if (scrollEl) {
      scrollEl.addEventListener('scroll', handleScroll, { passive: true });
    }
    window.addEventListener('resize', handleResize, { passive: true });

    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => measureAndApply(false, true))
        : null;
    if (ro) {
      ro.observe(container);
      if (scrollEl) ro.observe(scrollEl);
    }

    return () => {
      activeControlsRef.current?.stop();
      heightControlsRef.current?.stop();
      if (scrollEl) {
        scrollEl.removeEventListener('scroll', handleScroll);
      }
      window.removeEventListener('resize', handleResize);
      ro?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [containerRef, scrollContainerRef, prefersReduced]);

  return (
    <motion.span
      aria-hidden="true"
      style={{ y, height, opacity, clipPath }}
      className={`ld-nav-pill pointer-events-none absolute ${insetClass} top-0 z-0 rounded-lg bg-[var(--accent-primary)]/15 dark:bg-[var(--accent-primary)]/20 ring-1 ring-inset ring-[var(--accent-primary)]/40 ${className}`}
    />
  );
};
