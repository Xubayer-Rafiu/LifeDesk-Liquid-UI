import React, { useEffect, useState } from 'react';

interface SmoothCollapseProps {
  open: boolean;
  unmountWhenClosed?: boolean;
  className?: string;
  innerClassName?: string;
  children: React.ReactNode;
}

/**
 * Layout-friendly accordion container using CSS grid-template-rows (0fr <-> 1fr)
 * instead of per-frame Framer Motion JS height measurement.
 * Optionally unmounts hidden content after closing completes so inactive rows
 * do not consume DOM, style, or layout budget.
 */
export const SmoothCollapse: React.FC<SmoothCollapseProps> = ({
  open,
  unmountWhenClosed = false,
  className = '',
  innerClassName = '',
  children,
}) => {
  const [rendered, setRendered] = useState(() => (unmountWhenClosed ? open : true));
  const [expanded, setExpanded] = useState(open);

  useEffect(() => {
    if (!unmountWhenClosed) {
      setRendered(true);
      setExpanded(open);
      return;
    }

    if (open) {
      setRendered(true);
      let raf2 = 0;
      const raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          setExpanded(true);
        });
      });
      return () => {
        window.cancelAnimationFrame(raf1);
        if (raf2) window.cancelAnimationFrame(raf2);
      };
    }

    setExpanded(false);
    const timer = window.setTimeout(() => {
      setRendered(false);
    }, 270);
    return () => window.clearTimeout(timer);
  }, [open, unmountWhenClosed]);

  if (!rendered) return null;

  return (
    <div
      aria-hidden={!open}
      className={`ld-smooth-collapse ${expanded ? 'is-open' : ''} ${className}`}
    >
      <div className={`min-h-0 overflow-hidden ${innerClassName}`}>
        {children}
      </div>
    </div>
  );
};
