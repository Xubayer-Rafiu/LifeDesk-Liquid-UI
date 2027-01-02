import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'motion/react';
import {
  Image as ImageIcon,
  Monitor,
  Palette,
  RotateCcw,
  Slash,
  Smartphone,
  Trash2,
  Upload,
} from 'lucide-react';
import { ColorPickerField } from '../common/ColorPickerField';
import {
  WallpaperAsset,
  WallpaperAttachment,
  WallpaperFitMode,
  WallpaperPosition,
  WallpaperProfile,
  WallpaperSettings,
  getDefaultWallpaperProfile,
} from '../../types';
import {
  SOLID_BACKGROUND_SWATCHES,
  WALLPAPER_PRESETS,
  isHexColorDark,
  normalizeHexColor,
  optimizeWallpaperFile,
  resolveWallpaperBackground,
} from '../../lib/wallpaper';
import { AnimatedSwitch } from '../common/AnimatedSwitch';
import { SPRING_MORPH, SPRING_TACTILE } from '../../motion/springs';

interface WallpaperSettingsPanelProps {
  wallpaper: WallpaperSettings;
  assets: WallpaperAsset[];
  isDarkActive: boolean;
  onUpdateWallpaper: (next: WallpaperSettings) => void;
  onSaveAsset: (asset: WallpaperAsset) => void;
  onDeleteAsset: (id: string) => void;
  onStatus: (kind: 'ok' | 'error', text: string) => void;
}

type BackgroundAppearanceMode = 'none' | 'solid' | 'photo';

const POSITION_OPTIONS: { label: string; value: WallpaperPosition }[] = [
  { label: 'Center', value: 'center' },
  { label: 'Top', value: 'top' },
  { label: 'Bottom', value: 'bottom' },
  { label: 'Left', value: 'left' },
  { label: 'Right', value: 'right' },
  { label: 'Top Left', value: 'top left' },
  { label: 'Top Right', value: 'top right' },
  { label: 'Bottom Left', value: 'bottom left' },
  { label: 'Bottom Right', value: 'bottom right' },
];

export const WallpaperSettingsPanel: React.FC<WallpaperSettingsPanelProps> = ({
  wallpaper,
  assets,
  isDarkActive,
  onUpdateWallpaper,
  onSaveAsset,
  onDeleteAsset,
  onStatus,
}) => {
  const [target, setTarget] = useState<'desktop' | 'mobile'>('desktop');
  const [stagedAsset, setStagedAsset] = useState<WallpaperAsset | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeKey: 'desktop' | 'mobile' = wallpaper.separateMobile ? target : 'desktop';
  const profile = wallpaper[activeKey];
  const resolved = resolveWallpaperBackground(profile, assets);

  const defaultSolidForTheme = isDarkActive ? '#0F1B3A' : '#F3ECE2';
  const activeSolidColor = normalizeHexColor(profile.solidColor) || defaultSolidForTheme;
  const [previewSolidColor, setPreviewSolidColor] = useState<string | null>(null);
  const displaySolidColor = previewSolidColor || activeSolidColor;

  useEffect(() => {
    setPreviewSolidColor(null);
  }, [activeSolidColor, activeKey]);

  const currentMode: BackgroundAppearanceMode =
    profile.sourceType === 'none'
      ? 'none'
      : profile.sourceType === 'solid'
      ? 'solid'
      : 'photo';

  const customAsset = profile.assetId
    ? assets.find((a) => a.id === profile.assetId) || null
    : null;

  const updateProfile = (partial: Partial<WallpaperProfile>) => {
    const nextProfile: WallpaperProfile = { ...profile, ...partial };
    onUpdateWallpaper({
      ...wallpaper,
      [activeKey]: nextProfile,
    });
  };

  const handleSelectMode = (mode: BackgroundAppearanceMode) => {
    setStagedAsset(null);
    if (mode === 'none') {
      updateProfile({ sourceType: 'none' });
      return;
    }
    if (mode === 'solid') {
      updateProfile({
        sourceType: 'solid',
        solidColor: normalizeHexColor(profile.solidColor) || defaultSolidForTheme,
        overlayOpacity: Math.min(profile.overlayOpacity, 0.25),
      });
      return;
    }
    // Photo mode: restore existing custom image, preset, or default preset
    if (profile.assetId && assets.some((a) => a.id === profile.assetId)) {
      updateProfile({ sourceType: 'custom', presetId: null });
    } else if (profile.presetId && WALLPAPER_PRESETS.some((p) => p.id === profile.presetId)) {
      updateProfile({ sourceType: 'preset' });
    } else {
      const firstPreset = WALLPAPER_PRESETS[0];
      updateProfile({
        sourceType: 'preset',
        presetId: firstPreset.id,
        overlayOpacity: firstPreset.recommendedOverlay,
      });
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      const assetId = activeKey === 'mobile' ? 'wp_custom_mobile' : 'wp_custom_desktop';
      const optimized = await optimizeWallpaperFile(file, assetId);
      setStagedAsset(optimized);
    } catch (err) {
      onStatus('error', err instanceof Error ? err.message : 'Could not load image.');
    } finally {
      setUploading(false);
    }
  };

  const handleApplyStaged = () => {
    if (!stagedAsset) return;
    onSaveAsset(stagedAsset);
    updateProfile({
      sourceType: 'custom',
      presetId: null,
      assetId: stagedAsset.id,
      overlayOpacity: Math.max(0.22, profile.overlayOpacity),
    });
    setStagedAsset(null);
    onStatus(
      'ok',
      `Applied photo background "${stagedAsset.name}" (${Math.round(
        stagedAsset.sizeBytes / 1024
      )} KB saved locally).`
    );
  };

  const handleRemoveCustomPhoto = () => {
    const oldAssetId = profile.assetId;
    setStagedAsset(null);
    const firstPreset = WALLPAPER_PRESETS[0];
    updateProfile({
      sourceType: 'preset',
      presetId: firstPreset.id,
      assetId: null,
      overlayOpacity: firstPreset.recommendedOverlay,
    });
    if (oldAssetId) {
      const otherKey = activeKey === 'desktop' ? 'mobile' : 'desktop';
      if (wallpaper[otherKey].assetId !== oldAssetId) {
        onDeleteAsset(oldAssetId);
      }
    }
    onStatus('ok', 'Removed custom photo from local storage.');
  };

  const handleResetDefault = () => {
    const oldAssetId = profile.assetId;
    const def = getDefaultWallpaperProfile();
    onUpdateWallpaper({
      ...wallpaper,
      [activeKey]: def,
    });
    if (oldAssetId) {
      const otherKey = activeKey === 'desktop' ? 'mobile' : 'desktop';
      if (wallpaper[otherKey].assetId !== oldAssetId) {
        onDeleteAsset(oldAssetId);
      }
    }
    setStagedAsset(null);
    onStatus('ok', 'Reset background to No Background.');
  };

  const previewBg = stagedAsset
    ? { kind: 'image' as const, value: stagedAsset.dataUrl }
    : resolved;

  const solidContrastWarning =
    previewBg.kind === 'solid' &&
    previewBg.value !== null &&
    isHexColorDark(previewBg.value) !== isDarkActive;

  const previewScrimOpacity =
    previewBg.kind === 'solid'
      ? Math.max(profile.overlayOpacity * 0.55, solidContrastWarning ? 0.28 : 0.04)
      : Math.max(profile.overlayOpacity, isDarkActive ? 0.36 : 0.24);

  const prefersReduced = useReducedMotion();

  const activePreset =
    profile.sourceType === 'preset' && profile.presetId
      ? WALLPAPER_PRESETS.find((p) => p.id === profile.presetId) || null
      : null;

  const statusSummary =
    currentMode === 'none'
      ? `${isDarkActive ? 'Dark' : 'Light'} theme surface`
      : currentMode === 'solid'
      ? displaySolidColor
      : stagedAsset
      ? stagedAsset.name
      : customAsset
      ? customAsset.name
      : activePreset?.name || 'Preset photo';

  return (
    <div className="space-y-3.5">
      {/* Compact Inline Background Appearance Row */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        {/* Live Preview Thumbnail + Status Label */}
        <div className="flex items-center gap-3 min-w-0">
          <div
            aria-hidden="true"
            className="relative h-9 w-12 shrink-0 overflow-hidden rounded-lg border border-[var(--border-muted)] bg-[var(--app-background)]"
          >
            {currentMode === 'none' && (
              <div
                className="h-full w-full flex items-center justify-center"
                style={{ backgroundColor: 'var(--app-background)' }}
              >
                <span className="h-2.5 w-5 rounded-sm border border-[var(--border-muted)] bg-[var(--surface-card)]" />
              </div>
            )}
            {currentMode === 'solid' && (
              <div
                className="h-full w-full"
                style={{ backgroundColor: displaySolidColor }}
              />
            )}
            {currentMode === 'photo' && (
              <div
                className="h-full w-full"
                style={
                  previewBg.kind === 'image' && previewBg.value
                    ? {
                        backgroundImage: `url("${previewBg.value}")`,
                        backgroundSize: 'cover',
                        backgroundPosition: profile.position,
                      }
                    : previewBg.kind === 'gradient' && previewBg.value
                    ? { backgroundImage: previewBg.value }
                    : { background: activePreset?.previewStyle || 'var(--surface-elevated)' }
                }
              />
            )}
          </div>

          <div className="min-w-0">
            <h2 className="text-sm font-semibold leading-tight text-[var(--text-primary)]">
              Background Appearance
            </h2>
            <p className="mt-0.5 truncate text-[11px] text-[var(--text-secondary)]">
              <span className="font-medium text-[var(--text-strong)]">
                {currentMode === 'none'
                  ? 'No Background'
                  : currentMode === 'solid'
                  ? 'Solid'
                  : 'Photo'}
              </span>
              {' · '}
              <span className={currentMode === 'solid' ? 'font-mono' : ''}>
                {statusSummary}
              </span>
              {wallpaper.separateMobile && (
                <span className="ml-1.5 text-[var(--text-secondary)]">
                  ({activeKey === 'mobile' ? 'Mobile' : 'Desktop'})
                </span>
              )}
            </p>
          </div>
        </div>

        {/* Three-Choice Inline Selector + Separate Mobile Toggle */}
        <div className="flex flex-wrap items-center gap-3 lg:justify-end">
          <LayoutGroup id="settings-wallpaper-mode">
            <div
              role="radiogroup"
              aria-label="Background appearance"
              className="ld-segmented relative inline-flex w-full sm:w-auto rounded-lg border border-[var(--border-muted)] bg-[var(--app-background)] p-1 gap-0.5"
            >
              {(
                [
                  {
                    id: 'none' as BackgroundAppearanceMode,
                    label: 'No Background',
                    icon: <Slash className="h-3 w-3 shrink-0" />,
                  },
                  {
                    id: 'solid' as BackgroundAppearanceMode,
                    label: 'Solid',
                    icon: <Palette className="h-3 w-3 shrink-0" />,
                  },
                  {
                    id: 'photo' as BackgroundAppearanceMode,
                    label: 'Photo',
                    icon: <ImageIcon className="h-3 w-3 shrink-0" />,
                  },
                ]
              ).map((opt) => {
                const active = currentMode === opt.id;
                return (
                  <motion.button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    whileTap={prefersReduced ? undefined : { scale: 0.96 }}
                    transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                    onClick={() => handleSelectMode(opt.id)}
                    className={`relative z-10 inline-flex flex-1 sm:flex-none h-7 items-center justify-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors [transition-duration:var(--duration-fast)] [transition-timing-function:var(--ease-apple-out)] cursor-pointer whitespace-nowrap ${
                      active
                        ? 'text-[var(--accent-primary-fg)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]/70 hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="wallpaper-mode-thumb"
                        transition={prefersReduced ? { duration: 0 } : SPRING_MORPH}
                        className="ld-segmented-thumb absolute inset-0 -z-10 rounded-md bg-[var(--accent-primary)]"
                        aria-hidden="true"
                      />
                    )}
                    {opt.icon}
                    {opt.label}
                  </motion.button>
                );
              })}
            </div>
          </LayoutGroup>

          <div className="inline-flex items-center gap-2 shrink-0 text-[11px] font-medium text-[var(--text-strong)]">
            <AnimatedSwitch
              id="wallpaper-separate-mobile-switch"
              size="sm"
              checked={wallpaper.separateMobile}
              onChange={(checked) => {
                onUpdateWallpaper({
                  ...wallpaper,
                  separateMobile: checked,
                  mobile: checked ? { ...wallpaper.desktop } : wallpaper.mobile,
                });
              }}
              ariaLabel="Separate mobile background"
            />
            <label htmlFor="wallpaper-separate-mobile-switch" className="cursor-pointer whitespace-nowrap">
              Separate mobile
            </label>
          </div>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {wallpaper.separateMobile && (
          <motion.div
            key="wallpaper-separate-profile"
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
            className="flex items-center justify-between gap-2 border-t border-[var(--border-muted)]/60 pt-3"
          >
            <span className="text-[11px] text-[var(--text-secondary)]">
              Editing profile
            </span>
            <LayoutGroup id="wallpaper-profile-switch">
              <div className="relative inline-flex rounded-lg border border-[var(--border-muted)] bg-[var(--surface-elevated)]/60 p-0.5 gap-0.5">
                {(
                  [
                    { id: 'desktop' as const, label: 'Desktop / Tablet', icon: <Monitor className="h-3 w-3" /> },
                    { id: 'mobile' as const, label: 'Mobile', icon: <Smartphone className="h-3 w-3" /> },
                  ]
                ).map((t) => {
                  const active = target === t.id;
                  return (
                    <motion.button
                      key={t.id}
                      type="button"
                      whileTap={prefersReduced ? undefined : { scale: 0.96 }}
                      transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                      onClick={() => setTarget(t.id)}
                      className={`relative z-10 inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[11px] font-medium cursor-pointer transition-colors ${
                        active ? 'text-[var(--text-primary)]' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="wallpaper-profile-thumb"
                          transition={prefersReduced ? { duration: 0 } : SPRING_MORPH}
                          className="absolute inset-0 -z-10 rounded-md bg-[var(--surface-card)] shadow-sm"
                          aria-hidden="true"
                        />
                      )}
                      {t.icon}
                      {t.label}
                    </motion.button>
                  );
                })}
              </div>
            </LayoutGroup>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Solid or Photo Preview */}
      <AnimatePresence mode="wait" initial={false}>
        {currentMode !== 'none' && (
          <motion.div
            key={`wallpaper-preview-${currentMode}`}
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
            className="relative h-32 sm:h-36 w-full overflow-hidden rounded-xl border border-[var(--border-muted)] bg-[var(--app-background)]"
          >
          {previewBg.kind === 'solid' && previewBg.value && (
            <>
              <div
                className="absolute inset-0"
                style={{ backgroundColor: displaySolidColor }}
              />
              <div
                className="absolute inset-0 transition-colors duration-200"
                style={{
                  backgroundColor: isDarkActive
                    ? `rgba(11, 19, 43, ${previewScrimOpacity})`
                    : `rgba(253, 251, 247, ${previewScrimOpacity})`,
                }}
              />
            </>
          )}
          {(previewBg.kind === 'image' || previewBg.kind === 'gradient') && previewBg.value && (
            <>
              <div
                className="absolute inset-0"
                style={{
                  backgroundImage:
                    previewBg.kind === 'image' ? `url("${previewBg.value}")` : previewBg.value,
                  backgroundSize: previewBg.kind === 'image' ? profile.fit : 'cover',
                  backgroundPosition: profile.position,
                  backgroundRepeat: 'no-repeat',
                  opacity: profile.opacity,
                  filter: `blur(${profile.blurPx}px) brightness(${profile.brightness})`,
                  transform: profile.blurPx > 0 ? 'scale(1.04)' : undefined,
                }}
              />
              <div
                className="absolute inset-0"
                style={{
                  backgroundColor: isDarkActive
                    ? `rgba(11, 19, 43, ${previewScrimOpacity})`
                    : `rgba(253, 251, 247, ${previewScrimOpacity})`,
                }}
              />
            </>
          )}
          <div className="relative z-10 flex h-full items-center justify-center p-4">
            <div
              className="w-full max-w-sm rounded-xl border border-[var(--border-muted)] p-3.5 sm:p-4 shadow-sm backdrop-blur-md"
              style={{
                backgroundColor: isDarkActive
                  ? `rgba(18, 29, 61, ${Math.max(0.84, 1 - profile.panelTransparency)})`
                  : `rgba(255, 255, 255, ${Math.max(0.86, 1 - profile.panelTransparency)})`,
              }}
            >
              <p className="text-xs font-semibold text-[var(--text-primary)]">
                {stagedAsset
                  ? `Preview: ${stagedAsset.name}`
                  : currentMode === 'solid'
                  ? `Solid Background (${displaySolidColor})`
                  : 'Sample Content Card'}
              </p>
              <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                Readable card contrast is automatically maintained over your selected background in {isDarkActive ? 'Dark' : 'Light'} mode.
              </p>
            </div>
          </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* SOLID & PHOTO MODE PANELS */}
      <AnimatePresence mode="wait" initial={false}>
      {currentMode === 'solid' && (
        <motion.div
          key="wallpaper-solid-controls"
          initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
          transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
          className="space-y-4"
        >
          <div className="flex flex-wrap items-center gap-3">
            <ColorPickerField
              value={displaySolidColor}
              onChange={(hex) => setPreviewSolidColor(hex)}
              onCommit={(hex) => {
                setPreviewSolidColor(null);
                updateProfile({ sourceType: 'solid', solidColor: hex });
              }}
              ariaLabel="Pick solid background color"
              triggerLabel="Custom Color"
              swatchShapeClass="rounded-md"
            />

            <button
              type="button"
              onClick={handleResetDefault}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--input-border)] px-3 py-1.5 text-xs font-medium text-[var(--text-strong)] hover:bg-[var(--surface-hover)] cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset to None
            </button>
          </div>

          {solidContrastWarning && (
            <p className="rounded-lg border border-[var(--color-warning-border)] bg-[var(--color-warning-soft)] px-3 py-2 text-[11px] text-[var(--color-warning-text)]">
              This color contrasts sharply with {isDarkActive ? 'Dark' : 'Light'} mode, so a subtle readability tint is applied automatically.
            </p>
          )}

          <div>
            <p className="mb-2 text-xs font-medium text-[var(--text-strong)]">
              Curated Solid Colors
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {SOLID_BACKGROUND_SWATCHES.map((swatch) => {
                const active = activeSolidColor === swatch.color;
                return (
                  <motion.button
                    key={swatch.id}
                    type="button"
                    whileTap={prefersReduced ? undefined : { scale: 0.96 }}
                    transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                    onClick={() => {
                      setPreviewSolidColor(null);
                      updateProfile({ sourceType: 'solid', solidColor: swatch.color });
                    }}
                    className={`flex items-center gap-2 rounded-lg border p-2 text-left transition-[border-color,background-color,box-shadow] duration-150 cursor-pointer ${
                      active
                        ? 'border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/25 bg-[var(--surface-elevated)]'
                        : 'border-[var(--input-border)] hover:border-[var(--accent-primary)]/50'
                    }`}
                  >
                    <span
                      className="h-6 w-6 rounded-md border border-black/10 shrink-0"
                      style={{ backgroundColor: swatch.color }}
                      aria-hidden="true"
                    />
                    <span className="min-w-0">
                      <span className="block truncate text-[11px] font-medium text-[var(--text-primary)]">
                        {swatch.name}
                      </span>
                      <span className="block font-mono text-[10px] text-[var(--text-secondary)]">
                        {swatch.tone === 'dark' ? 'Dark' : 'Light'}
                      </span>
                    </span>
                  </motion.button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="font-medium text-[var(--text-strong)]">Theme Tint Overlay</span>
                <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                  {Math.round(profile.overlayOpacity * 100)}%
                </span>
              </div>
              <motion.input
                whileTap={prefersReduced ? undefined : { scaleY: 1.08 }}
                transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                type="range"
                min={0}
                max={0.85}
                step={0.05}
                value={profile.overlayOpacity}
                onChange={(e) => updateProfile({ overlayOpacity: Number(e.target.value) })}
                className="w-full accent-[var(--accent-primary)] cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="font-medium text-[var(--text-strong)]">Card Translucency</span>
                <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                  {Math.round(profile.panelTransparency * 100)}%
                </span>
              </div>
              <motion.input
                whileTap={prefersReduced ? undefined : { scaleY: 1.08 }}
                transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                type="range"
                min={0}
                max={0.25}
                step={0.02}
                value={Math.min(0.25, profile.panelTransparency)}
                onChange={(e) => updateProfile({ panelTransparency: Number(e.target.value) })}
                className="w-full accent-[var(--accent-primary)] cursor-pointer"
              />
            </div>
          </div>
        </motion.div>
      )}

      {/* PHOTO BACKGROUND CONTROLS */}
      {currentMode === 'photo' && (
        <motion.div
          key="wallpaper-photo-controls"
          initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
          transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
          className="space-y-4"
        >
          {stagedAsset && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/12 px-3.5 py-2.5 text-xs">
              <span className="text-[var(--text-primary)]">
                Ready to apply <strong>{stagedAsset.name}</strong> ({stagedAsset.width}×
                {stagedAsset.height} · {Math.round(stagedAsset.sizeBytes / 1024)} KB)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setStagedAsset(null)}
                  className="rounded-md px-2.5 py-1 font-medium text-[var(--text-strong)] hover:bg-[var(--surface-hover)] cursor-pointer"
                >
                  Cancel
                </button>
                <motion.button
                  whileTap={prefersReduced ? undefined : { scale: 0.96 }}
                  transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                  type="button"
                  onClick={handleApplyStaged}
                  className="rounded-md bg-[var(--accent-primary)] px-3 py-1 font-medium text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] cursor-pointer"
                >
                  Apply Photo
                </motion.button>
              </div>
            </div>
          )}

          {/* Upload, Remove & Reset actions */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3.5 text-xs font-medium text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-60 cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              {uploading ? 'Optimizing…' : customAsset ? 'Replace Device Photo' : 'Choose Photo from Device'}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/jpg,image/png,image/webp"
              onChange={(e) => void handleFileChange(e)}
              className="sr-only"
            />
            {customAsset && (
              <button
                type="button"
                onClick={handleRemoveCustomPhoto}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--color-error-border)] px-3 text-xs font-medium text-[var(--color-error-text)] hover:bg-[var(--color-error-soft)] cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove Photo
              </button>
            )}
            <button
              type="button"
              onClick={handleResetDefault}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--input-border)] px-3 text-xs font-medium text-[var(--text-strong)] hover:bg-[var(--surface-hover)] cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset to None
            </button>
          </div>

          {customAsset && (
            <p className="text-[11px] text-[var(--text-secondary)]">
              Saved locally: <strong className="text-[var(--text-primary)]">{customAsset.name}</strong> ({customAsset.width}×{customAsset.height} · {Math.round(customAsset.sizeBytes / 1024)} KB) — stored offline in your browser.
            </p>
          )}

          {/* Built-in Presets */}
          <div>
            <p className="mb-2 text-xs font-medium text-[var(--text-strong)]">
              Built-in Presets
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5">
              {WALLPAPER_PRESETS.map((preset) => {
                const active = profile.sourceType === 'preset' && profile.presetId === preset.id;
                return (
                  <motion.button
                    key={preset.id}
                    type="button"
                    whileTap={prefersReduced ? undefined : { scale: 0.96 }}
                    transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                    onClick={() => {
                      setStagedAsset(null);
                      updateProfile({
                        sourceType: 'preset',
                        presetId: preset.id,
                        overlayOpacity: preset.recommendedOverlay,
                      });
                    }}
                    className={`group overflow-hidden rounded-lg border text-left transition-[border-color,box-shadow] duration-150 cursor-pointer ${
                      active
                        ? 'border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/25'
                        : 'border-[var(--input-border)] hover:border-[var(--accent-primary)]/50'
                    }`}
                  >
                    <div
                      className="h-14 w-full"
                      style={{ background: preset.previewStyle }}
                    />
                    <div className="px-2 py-1 text-[11px] font-medium text-[var(--text-primary)] truncate">
                      {preset.name}
                    </div>
                  </motion.button>
                );
              })}
            </div>
          </div>

          {/* Fine-grained Customization Sliders */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="font-medium text-[var(--text-strong)]">Photo Opacity</span>
                <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                  {Math.round(profile.opacity * 100)}%
                </span>
              </div>
              <motion.input
                whileTap={prefersReduced ? undefined : { scaleY: 1.08 }}
                transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                value={profile.opacity}
                onChange={(e) => updateProfile({ opacity: Number(e.target.value) })}
                className="w-full accent-[var(--accent-primary)] cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="font-medium text-[var(--text-strong)]">Background Blur</span>
                <span className="font-mono tabular-nums text-[var(--text-secondary)]">{profile.blurPx}px</span>
              </div>
              <motion.input
                whileTap={prefersReduced ? undefined : { scaleY: 1.08 }}
                transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                type="range"
                min={0}
                max={24}
                step={1}
                value={profile.blurPx}
                onChange={(e) => updateProfile({ blurPx: Number(e.target.value) })}
                className="w-full accent-[var(--accent-primary)] cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="font-medium text-[var(--text-strong)]">Brightness</span>
                <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                  {Math.round(profile.brightness * 100)}%
                </span>
              </div>
              <motion.input
                whileTap={prefersReduced ? undefined : { scaleY: 1.08 }}
                transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                type="range"
                min={0.4}
                max={1.5}
                step={0.05}
                value={profile.brightness}
                onChange={(e) => updateProfile({ brightness: Number(e.target.value) })}
                className="w-full accent-[var(--accent-primary)] cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="font-medium text-[var(--text-strong)]">Contrast Overlay</span>
                <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                  {Math.round(profile.overlayOpacity * 100)}%
                </span>
              </div>
              <motion.input
                whileTap={prefersReduced ? undefined : { scaleY: 1.08 }}
                transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                type="range"
                min={0}
                max={0.85}
                step={0.05}
                value={profile.overlayOpacity}
                onChange={(e) => updateProfile({ overlayOpacity: Number(e.target.value) })}
                className="w-full accent-[var(--accent-primary)] cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="font-medium text-[var(--text-strong)]">Panel Transparency</span>
                <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                  {Math.round(profile.panelTransparency * 100)}%
                </span>
              </div>
              <motion.input
                whileTap={prefersReduced ? undefined : { scaleY: 1.08 }}
                transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                type="range"
                min={0}
                max={0.4}
                step={0.02}
                value={profile.panelTransparency}
                onChange={(e) => updateProfile({ panelTransparency: Number(e.target.value) })}
                className="w-full accent-[var(--accent-primary)] cursor-pointer"
              />
            </div>
          </div>

          {/* Display Mode / Position / Attachment */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 border-t border-[var(--border-muted)]/70 pt-3">
            <div>
              <label className="block text-[11px] font-medium text-[var(--text-strong)] mb-1.5">
                Display Mode
              </label>
              <select
                value={profile.fit}
                onChange={(e) => updateProfile({ fit: e.target.value as WallpaperFitMode })}
                className="h-9 w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none"
              >
                <option value="cover">Cover (fill screen)</option>
                <option value="contain">Contain (fit image)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[var(--text-strong)] mb-1.5">
                Position
              </label>
              <select
                value={profile.position}
                onChange={(e) => updateProfile({ position: e.target.value as WallpaperPosition })}
                className="h-9 w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none"
              >
                {POSITION_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[var(--text-strong)] mb-1.5">
                Behavior
              </label>
              <select
                value={profile.attachment}
                onChange={(e) => updateProfile({ attachment: e.target.value as WallpaperAttachment })}
                className="h-9 w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none"
              >
                <option value="fixed">Fixed background</option>
                <option value="scroll">Scroll with page</option>
              </select>
            </div>
          </div>
        </motion.div>
      )}
      </AnimatePresence>
    </div>
  );
};
