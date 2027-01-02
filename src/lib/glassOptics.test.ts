import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildThemeTokenMap,
  computeGlassOpticalTokens,
  DEFAULT_DARK_COLOR_PALETTE,
  DEFAULT_LIGHT_COLOR_PALETTE,
  normalizeCustomPalettes,
} from './themes.ts';
import { THEME_PRESETS } from './themePresets.ts';
import {
  DRAG_SPRING_CONFIG,
  EASE_OPTIC,
  SPRING_MODAL,
  SPRING_MORPH,
  SPRING_TACTILE,
  SPRING_WIDGET,
} from '../motion/springs.ts';

const REQUIRED_GLASS_KEYS = [
  '--glass-bg',
  '--glass-border',
  '--glass-highlight',
  '--glass-blur',
  '--glass-sat',
  '--glass-rim-opacity',
  '--glass-sheen-color',
  '--glass-shadow',
] as const;

describe('Framer Motion spring presets (src/motion/springs.ts)', () => {
  it('exports exact physics presets for morph, widget, modal, tactile, and optic curve', () => {
    assert.deepEqual(SPRING_MORPH, {
      type: 'spring',
      stiffness: 420,
      damping: 34,
      mass: 0.85,
    });
    assert.deepEqual(SPRING_WIDGET, {
      type: 'spring',
      stiffness: 320,
      damping: 28,
      mass: 1,
    });
    assert.deepEqual(SPRING_MODAL, {
      type: 'spring',
      stiffness: 380,
      damping: 30,
      mass: 0.9,
    });
    assert.deepEqual(SPRING_TACTILE, {
      type: 'spring',
      stiffness: 550,
      damping: 26,
      mass: 0.6,
    });
    assert.deepEqual(EASE_OPTIC, [0.32, 0.72, 0, 1]);
    assert.equal(DRAG_SPRING_CONFIG.dragElastic, 0.14);
    assert.equal(DRAG_SPRING_CONFIG.dragMomentum, false);
    assert.deepEqual(DRAG_SPRING_CONFIG.dragTransition, {
      bounceStiffness: 340,
      bounceDamping: 26,
    });
  });
});

describe('Theme-derived Liquid Glass optical tokens', () => {
  it('preserves all 28 built-in presets and derives valid --glass-* tokens for every preset', () => {
    assert.equal(THEME_PRESETS.length, 28, 'All 28 built-in presets must remain registered');

    const seenIds = new Set<string>();
    const seenPrimaryAccents = new Set<string>();

    for (const preset of THEME_PRESETS) {
      assert.equal(seenIds.has(preset.id), false, `Duplicate preset id: ${preset.id}`);
      seenIds.add(preset.id);

      const palettes = normalizeCustomPalettes({
        light: preset.mode === 'light' ? preset.colors : DEFAULT_LIGHT_COLOR_PALETTE,
        dark: preset.mode === 'dark' ? preset.colors : DEFAULT_DARK_COLOR_PALETTE,
      });

      const tokens = buildThemeTokenMap(preset.mode, palettes);

      // Original palette identity is preserved verbatim
      assert.equal(tokens['--app-background'], preset.colors.appBackground.toUpperCase());
      assert.equal(tokens['--surface-card'], preset.colors.surfaceCard.toUpperCase());
      assert.equal(tokens['--accent-primary'], preset.colors.accentPrimary.toUpperCase());
      assert.equal(tokens['--text-primary'], preset.colors.textPrimary.toUpperCase());
      seenPrimaryAccents.add(`${preset.mode}:${tokens['--accent-primary']}:${tokens['--surface-card']}`);

      // Every required --glass-* token exists and is well-formed
      for (const key of REQUIRED_GLASS_KEYS) {
        const val = tokens[key];
        assert.equal(typeof val, 'string', `${preset.id} missing ${key}`);
        assert.ok(val.length > 0, `${preset.id} has empty ${key}`);
        assert.equal(/NaN|undefined|null/i.test(val), false, `${preset.id} ${key} malformed: ${val}`);
      }

      // Rim opacity stays within safe contrast bounds per polarity
      const rim = Number(tokens['--glass-rim-opacity']);
      assert.ok(Number.isFinite(rim), `${preset.id} rim opacity must be finite`);
      if (preset.mode === 'dark') {
        assert.ok(rim >= 0.14 && rim <= 0.28, `${preset.id} dark rim ${rim} out of range`);
        assert.equal(tokens['--glass-blur'], '24px');
        assert.equal(tokens['--glass-sat'], '172%');
      } else {
        assert.ok(rim >= 0.44 && rim <= 0.78, `${preset.id} light rim ${rim} out of range`);
        assert.equal(tokens['--glass-blur'], '22px');
        assert.equal(tokens['--glass-sat'], '180%');
      }
    }

    assert.ok(seenPrimaryAccents.size >= 25, 'Presets must remain visually distinct');
  });

  it('clamps rim and sheen cleanly under extreme custom accent overrides', () => {
    const extremes = ['#FFFFFF', '#000000', '#FFFF00', '#00FFAA', '#FF0066'];

    for (const accent of extremes) {
      const darkOptics = computeGlassOpticalTokens('dark', {
        ...DEFAULT_DARK_COLOR_PALETTE,
        accentPrimary: accent,
      });
      const lightOptics = computeGlassOpticalTokens('light', {
        ...DEFAULT_LIGHT_COLOR_PALETTE,
        accentPrimary: accent,
      });

      const darkRim = Number(darkOptics['--glass-rim-opacity']);
      const lightRim = Number(lightOptics['--glass-rim-opacity']);
      assert.ok(darkRim >= 0.14 && darkRim <= 0.28, `dark rim for ${accent}: ${darkRim}`);
      assert.ok(lightRim >= 0.44 && lightRim <= 0.78, `light rim for ${accent}: ${lightRim}`);
      assert.match(darkOptics['--glass-sheen-color'], /^rgba\(\d+, \d+, \d+, [\d.]+\)$/);
      assert.match(lightOptics['--glass-sheen-color'], /^rgba\(\d+, \d+, \d+, [\d.]+\)$/);
    }
  });

  it('keeps default dark and light sheen colors distinct when accents differ', () => {
    const coralLight = computeGlassOpticalTokens('light', {
      ...DEFAULT_LIGHT_COLOR_PALETTE,
      accentPrimary: '#FF5733',
    });
    const tealLight = computeGlassOpticalTokens('light', {
      ...DEFAULT_LIGHT_COLOR_PALETTE,
      accentPrimary: '#0D9488',
    });
    assert.notEqual(coralLight['--glass-sheen-color'], tealLight['--glass-sheen-color']);
    assert.notEqual(coralLight['--glass-highlight'], tealLight['--glass-highlight']);
  });
});
