import React from 'react';
import { motion, type HTMLMotionProps } from 'motion/react';
import { useSpecularSheen } from '../../hooks/useSpecularSheen';

export interface LiquidGlassSurfaceProps extends HTMLMotionProps<'div'> {
  /** Radius of the pointer-tracking specular highlight in px. */
  sheenRadius?: number;
  /** Disable pointer sheen (for nested or disabled surfaces). */
  disableSheen?: boolean;
  children: React.ReactNode;
}

/**
 * Reusable theme-aware Liquid Glass container with GPU-composited pointer
 * specular sheen driven entirely by active theme `--glass-*` tokens.
 */
export const LiquidGlassSurface: React.FC<LiquidGlassSurfaceProps> = ({
  sheenRadius = 240,
  disableSheen = false,
  className = '',
  children,
  onPointerMove,
  onPointerEnter,
  onPointerLeave,
  ...rest
}) => {
  const { sheenStyle, handlers, isSheenActive } = useSpecularSheen<HTMLDivElement>({
    radius: sheenRadius,
    disabled: disableSheen,
  });

  return (
    <motion.div
      {...rest}
      onPointerMove={(e) => {
        handlers.onPointerMove(e);
        onPointerMove?.(e);
      }}
      onPointerEnter={(e) => {
        handlers.onPointerEnter(e);
        onPointerEnter?.(e);
      }}
      onPointerLeave={(e) => {
        handlers.onPointerLeave();
        onPointerLeave?.(e);
      }}
      className={`ld-liquid-surface relative overflow-hidden ${className}`}
    >
      {isSheenActive && (
        <motion.span
          aria-hidden="true"
          style={sheenStyle}
          className="ld-specular-sheen pointer-events-none absolute inset-0 z-0 rounded-[inherit] transition-opacity duration-200"
        />
      )}
      <div className="relative z-[1] h-full w-full">{children}</div>
    </motion.div>
  );
};
