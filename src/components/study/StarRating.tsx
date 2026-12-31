import React, { useState } from 'react';
import { Star } from 'lucide-react';
import { clampImportance } from '../../lib/study';

interface StarRatingProps {
  value: number | undefined;
  onChange: (next: number) => void;
  ariaLabel: string;
  size?: 'xs' | 'sm';
  className?: string;
}

const STARS = [1, 2, 3, 4, 5] as const;

/**
 * Conventional 0–5 star importance rating control.
 * Clicking the currently active star resets the rating back to 0.
 */
export const StarRating: React.FC<StarRatingProps> = React.memo(({
  value,
  onChange,
  ariaLabel,
  size = 'sm',
  className = '',
}) => {
  const current = clampImportance(value);
  const [hoverStar, setHoverStar] = useState<number | null>(null);
  const activeCount = hoverStar !== null ? hoverStar : current;
  const iconClass = size === 'xs' ? 'h-3 w-3' : 'h-3.5 w-3.5';

  const handleSelect = (star: number, e: React.MouseEvent) => {
    e.stopPropagation();
    onChange(current === star ? 0 : star);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      onChange(Math.min(5, current + 1));
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      e.stopPropagation();
      onChange(Math.max(0, current - 1));
    } else if (e.key === '0' || e.key === 'Backspace' || e.key === 'Delete') {
      e.preventDefault();
      e.stopPropagation();
      onChange(0);
    } else if (/^[1-5]$/.test(e.key)) {
      e.preventDefault();
      e.stopPropagation();
      const num = Number(e.key);
      onChange(current === num ? 0 : num);
    }
  };

  return (
    <div
      role="group"
      aria-label={`${ariaLabel} (${current} of 5 stars)`}
      tabIndex={0}
      onClick={(e) => e.stopPropagation()}
      onMouseLeave={() => setHoverStar(null)}
      onKeyDown={handleKeyDown}
      className={`inline-flex shrink-0 items-center gap-0.5 rounded focus-visible:outline-2 focus-visible:outline-[var(--accent-primary)] ${className}`}
      title={current === 0 ? 'Unrated — click a star to rate (1–5)' : `${current}/5 stars — click active star to clear`}
    >
      {STARS.map((star) => {
        const filled = star <= activeCount;
        return (
          <button
            key={star}
            type="button"
            tabIndex={-1}
            onMouseEnter={() => setHoverStar(star)}
            onClick={(e) => handleSelect(star, e)}
            aria-label={`Rate ${star} star${star === 1 ? '' : 's'}${current === star ? ' (click again to clear)' : ''}`}
            aria-pressed={current === star}
            className="inline-flex h-5 w-5 items-center justify-center rounded transition-transform hover:scale-110 active:scale-95 cursor-pointer"
          >
            <Star
              className={`${iconClass} transition-colors ${
                filled
                  ? 'text-amber-500 fill-amber-500'
                  : 'text-[var(--text-secondary)]/45 hover:text-amber-400'
              }`}
            />
          </button>
        );
      })}
    </div>
  );
});
