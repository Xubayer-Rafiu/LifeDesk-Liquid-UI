import { WallpaperAsset, WallpaperProfile } from '../types';
import { generateId } from './db';

export interface WallpaperPreset {
  id: string;
  name: string;
  kind: 'image' | 'gradient';
  imageUrl?: string;
  cssGradient?: string;
  previewStyle: string;
  recommendedOverlay: number;
}

export interface SolidBackgroundSwatch {
  id: string;
  name: string;
  color: string;
  tone: 'light' | 'dark';
}

export const SOLID_BACKGROUND_SWATCHES: SolidBackgroundSwatch[] = [
  { id: 'warm-linen', name: 'Warm Linen', color: '#F3ECE2', tone: 'light' },
  { id: 'soft-peach', name: 'Warm Sand', color: '#F6E6D9', tone: 'light' },
  { id: 'morning-sage', name: 'Soft Sage', color: '#E5F0EA', tone: 'light' },
  { id: 'mist-blue', name: 'Cool Mist', color: '#E6EEF6', tone: 'light' },
  { id: 'lavender-cloud', name: 'Soft Lilac', color: '#ECE8F6', tone: 'light' },
  { id: 'midnight-navy', name: 'Deep Navy', color: '#0F1B3A', tone: 'dark' },
  { id: 'slate-dusk', name: 'Slate Dusk', color: '#1E293B', tone: 'dark' },
  { id: 'forest-night', name: 'Pine Night', color: '#122624', tone: 'dark' },
  { id: 'plum-charcoal', name: 'Velvet Plum', color: '#241B35', tone: 'dark' },
  { id: 'warm-espresso', name: 'Espresso', color: '#261E1B', tone: 'dark' },
];

export function normalizeHexColor(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toUpperCase();
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return null;
}

export function isHexColorDark(hex: string): boolean {
  const normalized = normalizeHexColor(hex);
  if (!normalized) return false;
  const r = parseInt(normalized.slice(1, 3), 16) / 255;
  const g = parseInt(normalized.slice(3, 5), 16) / 255;
  const b = parseInt(normalized.slice(5, 7), 16) / 255;
  const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const luminance = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  return luminance < 0.4;
}

export const WALLPAPER_PRESETS: WallpaperPreset[] = [
  {
    id: 'misty-alpine',
    name: 'Misty Alpine',
    kind: 'image',
    imageUrl: '/src/assets/images/wallpaper_misty_alpine_1798302556973.jpg',
    previewStyle: 'url(/src/assets/images/wallpaper_misty_alpine_1798302556973.jpg) center / cover',
    recommendedOverlay: 0.3,
  },
  {
    id: 'coastal-horizon',
    name: 'Coastal Dusk',
    kind: 'image',
    imageUrl: '/src/assets/images/wallpaper_coastal_horizon_1798302558169.jpg',
    previewStyle: 'url(/src/assets/images/wallpaper_coastal_horizon_1798302558169.jpg) center / cover',
    recommendedOverlay: 0.25,
  },
  {
    id: 'architectural-light',
    name: 'Frosted Concrete',
    kind: 'image',
    imageUrl: '/src/assets/images/wallpaper_architectural_light_1798302555451.jpg',
    previewStyle: 'url(/src/assets/images/wallpaper_architectural_light_1798302555451.jpg) center / cover',
    recommendedOverlay: 0.22,
  },
  {
    id: 'slate-aura',
    name: 'Slate Calm',
    kind: 'gradient',
    cssGradient: 'radial-gradient(circle at 18% 20%, #dbeafe 0%, #f1f5f9 45%, #e2e8f0 100%)',
    previewStyle: 'radial-gradient(circle at 18% 20%, #dbeafe 0%, #f1f5f9 45%, #e2e8f0 100%)',
    recommendedOverlay: 0.12,
  },
  {
    id: 'deep-nordic',
    name: 'Deep Nordic',
    kind: 'gradient',
    cssGradient: 'radial-gradient(circle at 75% 15%, #1e3a5f 0%, #0f172a 55%, #090d16 100%)',
    previewStyle: 'radial-gradient(circle at 75% 15%, #1e3a5f 0%, #0f172a 55%, #090d16 100%)',
    recommendedOverlay: 0.18,
  },
  {
    id: 'soft-sage',
    name: 'Morning Sage',
    kind: 'gradient',
    cssGradient: 'linear-gradient(135deg, #ecfdf5 0%, #f0f9ff 50%, #f1f5f9 100%)',
    previewStyle: 'linear-gradient(135deg, #ecfdf5 0%, #f0f9ff 50%, #f1f5f9 100%)',
    recommendedOverlay: 0.1,
  },
];

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const MAX_DIMENSION = 1600;

/**
 * Optimizes an uploaded JPG/PNG/WebP image client-side using a canvas so it stays crisp
 * while keeping IndexedDB, offline backups, and Nearby Sync payloads fast and compact.
 */
export async function optimizeWallpaperFile(
  file: File,
  targetAssetId: string
): Promise<WallpaperAsset> {
  if (!ALLOWED_IMAGE_TYPES.has(file.type.toLowerCase())) {
    throw new Error('Please select a JPG, JPEG, PNG, or WebP image.');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Image file must be smaller than 15 MB.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode selected image.'));
      el.src = objectUrl;
    });

    let width = img.naturalWidth || 1280;
    let height = img.naturalHeight || 720;
    const maxSide = Math.max(width, height);
    if (maxSide > MAX_DIMENSION) {
      const scale = MAX_DIMENSION / maxSide;
      width = Math.round(width * scale);
      height = Math.round(height * scale);
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Image canvas is unavailable in this browser.');
    ctx.drawImage(img, 0, 0, width, height);

    // Prefer WebP for compact storage with fallback to JPEG
    let dataUrl = canvas.toDataURL('image/webp', 0.78);
    let mimeType = 'image/webp';
    if (!dataUrl.startsWith('data:image/webp')) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.78);
      mimeType = 'image/jpeg';
    }

    const sizeBytes = Math.round((dataUrl.length * 3) / 4);
    const nowIso = new Date().toISOString();
    return {
      id: targetAssetId || generateId(),
      name: file.name,
      mimeType,
      dataUrl,
      width,
      height,
      sizeBytes,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function resolveWallpaperBackground(
  profile: WallpaperProfile,
  assets: WallpaperAsset[]
): { kind: 'none' | 'solid' | 'image' | 'gradient'; value: string | null } {
  if (profile.sourceType === 'solid') {
    const color = normalizeHexColor(profile.solidColor);
    if (color) return { kind: 'solid', value: color };
    return { kind: 'none', value: null };
  }
  if (profile.sourceType === 'preset' && profile.presetId) {
    const preset = WALLPAPER_PRESETS.find((p) => p.id === profile.presetId);
    if (!preset) return { kind: 'none', value: null };
    if (preset.kind === 'image' && preset.imageUrl) {
      return { kind: 'image', value: preset.imageUrl };
    }
    if (preset.kind === 'gradient' && preset.cssGradient) {
      return { kind: 'gradient', value: preset.cssGradient };
    }
  }
  if (profile.sourceType === 'custom' && profile.assetId) {
    const asset = assets.find((a) => a.id === profile.assetId);
    if (asset?.dataUrl) {
      return { kind: 'image', value: asset.dataUrl };
    }
  }
  return { kind: 'none', value: null };
}
