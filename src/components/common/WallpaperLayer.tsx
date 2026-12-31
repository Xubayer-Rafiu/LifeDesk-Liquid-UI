import React, { useMemo } from 'react';
import { WallpaperAsset, WallpaperSettings } from '../../types';
import { isHexColorDark, resolveWallpaperBackground } from '../../lib/wallpaper';

interface WallpaperLayerProps {
  wallpaper: WallpaperSettings;
  assets: WallpaperAsset[];
  isDarkActive: boolean;
  isMobileViewport: boolean;
}

export const WallpaperLayer: React.FC<WallpaperLayerProps> = ({
  wallpaper,
  assets,
  isDarkActive,
  isMobileViewport,
}) => {
  const profile = wallpaper.separateMobile && isMobileViewport ? wallpaper.mobile : wallpaper.desktop;
  const resolved = useMemo(() => resolveWallpaperBackground(profile, assets), [profile, assets]);

  if (resolved.kind === 'none' || !resolved.value) return null;

  if (resolved.kind === 'solid') {
    const colorIsDark = isHexColorDark(resolved.value);
    const themeMismatch = isDarkActive !== colorIsDark;
    // Gently blend toward the active theme background if user picks a contrasting solid color
    // so text, icons, and borders stay readable in Light, Dark, and System modes.
    const minScrim = themeMismatch ? 0.28 : 0.04;
    const scrimOpacity = Math.max(profile.overlayOpacity * 0.55, minScrim);
    const scrimColor = `color-mix(in srgb, var(--app-background, ${
      isDarkActive ? '#0B132B' : '#FDFBF7'
    }) ${Math.round(scrimOpacity * 100)}%, transparent)`;

    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      >
        <div
          className="h-full w-full transition-colors duration-200"
          style={{ backgroundColor: resolved.value }}
        />
        <div
          className="absolute inset-0 transition-colors duration-200"
          style={{ backgroundColor: scrimColor }}
        />
      </div>
    );
  }

  const isFixed = profile.attachment === 'fixed';
  const effectiveScrimOpacity = Math.max(profile.overlayOpacity, isDarkActive ? 0.36 : 0.24);
  const scrimColor = `color-mix(in srgb, var(--app-background, ${isDarkActive ? '#0B132B' : '#FDFBF7'}) ${Math.round(effectiveScrimOpacity * 100)}%, transparent)`;

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none inset-0 z-0 overflow-hidden ${isFixed ? 'fixed' : 'absolute'}`}
    >
      <div
        className="h-full w-full"
        style={{
          backgroundImage: resolved.kind === 'image' ? `url("${resolved.value}")` : resolved.value,
          backgroundSize: resolved.kind === 'image' ? profile.fit : 'cover',
          backgroundPosition: profile.position,
          backgroundRepeat: 'no-repeat',
          opacity: profile.opacity,
          filter:
            profile.blurPx > 0 || profile.brightness !== 1
              ? `blur(${profile.blurPx}px) brightness(${profile.brightness})`
              : undefined,
          transform: profile.blurPx > 0 ? 'scale(1.04)' : undefined,
        }}
      />
      <div
        className="absolute inset-0"
        style={{
          backgroundColor: scrimColor,
        }}
      />
    </div>
  );
};
