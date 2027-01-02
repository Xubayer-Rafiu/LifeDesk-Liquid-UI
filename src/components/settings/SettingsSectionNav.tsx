import React, { useEffect, useRef } from 'react';
import { LayoutGroup, motion, useReducedMotion } from 'motion/react';
import { SPRING_MORPH, SPRING_TACTILE, TACTILE_TAP } from '../../motion/springs';

export interface SettingsNavItem {
  id: string;
  label: string;
  domId: string;
}

interface SettingsSectionNavProps {
  items: readonly SettingsNavItem[];
  activeId: string;
  isStuck: boolean;
  onSelect: (id: string) => void;
}

export const SettingsSectionNav: React.FC<SettingsSectionNavProps> = React.memo(
  ({ items, activeId, isStuck, onSelect }) => {
    const prefersReduced = useReducedMotion();
    const scrollerRef = useRef<HTMLDivElement | null>(null);
    const buttonRefs = useRef<Record<string, HTMLButtonElement | null>>({});

    // Keep the active anchor comfortably visible inside the mobile horizontal rail
    // without touching vertical page scroll.
    useEffect(() => {
      const container = scrollerRef.current;
      const activeBtn = buttonRefs.current[activeId];
      if (!container || !activeBtn) return;

      const containerWidth = container.clientWidth;
      if (container.scrollWidth <= containerWidth + 1) return;

      const btnLeft = activeBtn.offsetLeft;
      const btnWidth = activeBtn.offsetWidth;
      const desiredLeft = Math.max(
        0,
        Math.min(
          container.scrollWidth - containerWidth,
          btnLeft - (containerWidth - btnWidth) / 2
        )
      );

      if (Math.abs(container.scrollLeft - desiredLeft) > 4) {
        container.scrollTo({
          left: desiredLeft,
          behavior: prefersReduced ? 'auto' : 'smooth',
        });
      }
    }, [activeId, prefersReduced]);

    const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
      let targetIndex: number | null = null;
      if (e.key === 'ArrowRight') {
        targetIndex = (index + 1) % items.length;
      } else if (e.key === 'ArrowLeft') {
        targetIndex = (index - 1 + items.length) % items.length;
      } else if (e.key === 'Home') {
        targetIndex = 0;
      } else if (e.key === 'End') {
        targetIndex = items.length - 1;
      }

      if (targetIndex === null) return;
      e.preventDefault();
      const target = items[targetIndex];
      buttonRefs.current[target.id]?.focus();
      onSelect(target.id);
    };

    return (
      <div className="sticky -top-3 sm:-top-6 z-20 -mt-1 pt-2 pb-1">
        <nav
          aria-label="Settings sections"
          className={`ld-settings-rail rounded-xl border p-1 ${isStuck ? 'is-stuck' : ''}`}
        >
          <LayoutGroup id="settings-section-nav">
            <motion.div
              ref={scrollerRef}
              layoutScroll
              className="flex items-center gap-0.5 overflow-x-auto no-scrollbar scroll-smooth"
            >
              {items.map((item, idx) => {
                const active = item.id === activeId;
                return (
                  <motion.button
                    key={item.id}
                    ref={(el) => {
                      buttonRefs.current[item.id] = el;
                    }}
                    type="button"
                    aria-current={active ? 'location' : undefined}
                    whileTap={prefersReduced ? undefined : TACTILE_TAP}
                    transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                    onClick={() => onSelect(item.id)}
                    onKeyDown={(e) => handleKeyDown(e, idx)}
                    className={`ld-settings-nav-btn relative z-10 inline-flex min-h-[34px] shrink-0 items-center justify-center rounded-lg px-3 py-1.5 text-xs whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--focus-ring)] ${
                      active
                        ? 'font-semibold text-[var(--text-primary)]'
                        : 'font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]/60 hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="settings-section-nav-pill"
                        transition={prefersReduced ? { duration: 0 } : SPRING_MORPH}
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 -z-10 rounded-lg border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/14 dark:border-[var(--accent-primary)]/35 dark:bg-[var(--accent-primary)]/16"
                      />
                    )}
                    {item.label}
                  </motion.button>
                );
              })}
            </motion.div>
          </LayoutGroup>
        </nav>
      </div>
    );
  }
);

SettingsSectionNav.displayName = 'SettingsSectionNav';
