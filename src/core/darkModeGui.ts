import type { RgbaImage } from './panoramaSlicer';

export type DarkModePresetId = 'obsidian' | 'midnight' | 'pitch' | 'deepslate';

export interface DarkModeScope {
  containers: boolean;
  widgets: boolean;
  tooltips: boolean;
}

export interface DarkModeOptions {
  preset: DarkModePresetId;
  /** 0..100: how dark the main #C6C6C6 panels become */
  panelDarkness: number;
  /** 0..100: contrast separation between slot interiors (#8B8B8B) and panels */
  slotContrast: number;
  /** 0..100: strength of top-left highlight bevels and bottom-right shadows */
  bevelStrength: number;
  /** 0..100: saturation threshold above which colored icons are left untouched */
  saturationThreshold: number;
  /** Subtle tint hex applied to neutral UI tones */
  tintHex: string;
  /** Optional accent border tint applied to outer/strong bevel edges */
  accentBorderEnabled: boolean;
  accentBorderHex: string;
  accentBorderStrength: number; // 0..100
}

export const DARK_MODE_PRESETS: Record<
  DarkModePresetId,
  { label: string; options: DarkModeOptions }
> = {
  obsidian: {
    label: 'Obsidian Charcoal',
    options: {
      preset: 'obsidian',
      panelDarkness: 78,
      slotContrast: 62,
      bevelStrength: 42,
      saturationThreshold: 18,
      tintHex: '#1c1c20',
      accentBorderEnabled: false,
      accentBorderHex: '#d99b38',
      accentBorderStrength: 35,
    },
  },
  midnight: {
    label: 'Midnight Slate',
    options: {
      preset: 'midnight',
      panelDarkness: 74,
      slotContrast: 58,
      bevelStrength: 46,
      saturationThreshold: 18,
      tintHex: '#18202c',
      accentBorderEnabled: true,
      accentBorderHex: '#539bf5',
      accentBorderStrength: 28,
    },
  },
  pitch: {
    label: 'High-Contrast Black',
    options: {
      preset: 'pitch',
      panelDarkness: 92,
      slotContrast: 72,
      bevelStrength: 60,
      saturationThreshold: 15,
      tintHex: '#0b0b0d',
      accentBorderEnabled: false,
      accentBorderHex: '#f4f4f5',
      accentBorderStrength: 25,
    },
  },
  deepslate: {
    label: 'Warm Deepslate',
    options: {
      preset: 'deepslate',
      panelDarkness: 76,
      slotContrast: 55,
      bevelStrength: 44,
      saturationThreshold: 18,
      tintHex: '#23201e',
      accentBorderEnabled: true,
      accentBorderHex: '#d99b38',
      accentBorderStrength: 30,
    },
  },
};

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [28, 28, 32];
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return [
    Number.isFinite(r) ? r : 28,
    Number.isFinite(g) ? g : 28,
    Number.isFinite(b) ? b : 32,
  ];
}

export function matchesDarkModeScope(path: string, scope: DarkModeScope): boolean {
  const lower = path.replace(/\\/g, '/').toLowerCase();
  if (!lower.endsWith('.png')) return false;
  if (lower.includes('/title/')) return false;
  if (lower.includes('/boss_bar/')) return false;

  if (scope.containers) {
    if (
      lower.includes('assets/minecraft/textures/gui/container/') ||
      lower.includes('assets/minecraft/textures/gui/sprites/container/')
    ) {
      return true;
    }
  }
  if (scope.widgets) {
    if (
      lower.includes('assets/minecraft/textures/gui/sprites/widget/') ||
      lower === 'assets/minecraft/textures/gui/sprites/hud/hotbar.png' ||
      lower === 'assets/minecraft/textures/gui/sprites/hud/hotbar_selection.png' ||
      lower === 'assets/minecraft/textures/gui/sprites/hud/hotbar_offhand_left.png' ||
      lower === 'assets/minecraft/textures/gui/sprites/hud/hotbar_offhand_right.png' ||
      lower === 'assets/minecraft/textures/gui/widgets.png'
    ) {
      return true;
    }
  }
  if (scope.tooltips) {
    if (
      lower.includes('assets/minecraft/textures/gui/sprites/tooltip/') ||
      lower.includes('assets/minecraft/textures/gui/sprites/toast/') ||
      lower === 'assets/minecraft/textures/gui/toasts.png'
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Pure in-memory neutral-gray recoloring for Minecraft GUI textures.
 * Remaps neutral panels (~#C6C6C6), slot interiors (~#8B8B8B), white bevels (~#FFFFFF),
 * and dark shadows (~#555555) to dark-mode tones while preserving high-saturation
 * colored icons (fire flames, potions, emeralds, hearts, arrows).
 */
export function applyDarkModeGuiRgba(src: RgbaImage, opts: DarkModeOptions): RgbaImage {
  const { width, height, data } = src;
  const out = new Uint8ClampedArray(data.length);
  const [tintR, tintG, tintB] = parseHexRgb(opts.tintHex);
  const tintLuma = 0.2126 * tintR + 0.7152 * tintG + 0.0722 * tintB || 1;
  const tintRatioR = tintR / tintLuma;
  const tintRatioG = tintG / tintLuma;
  const tintRatioB = tintB / tintLuma;

  const [accR, accG, accB] = parseHexRgb(opts.accentBorderHex);

  const panelTarget = 12 + (1 - opts.panelDarkness / 100) * 90; // 12..102
  const slotDrop = 8 + (opts.slotContrast / 100) * 28;
  const slotTarget = Math.max(4, panelTarget - slotDrop);
  const bevelDelta = 10 + (opts.bevelStrength / 100) * 72;
  const highlightTarget = Math.min(220, panelTarget + bevelDelta);
  const shadowTarget = Math.max(2, slotTarget - bevelDelta * 0.45);
  const satThresh = opts.saturationThreshold / 100;
  const satFeather = Math.max(0.06, satThresh * 0.6);

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const a = data[i + 3];

    if (a === 0) {
      out[i] = r;
      out[i + 1] = g;
      out[i + 2] = b;
      out[i + 3] = 0;
      continue;
    }

    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const sat = maxC === 0 ? 0 : (maxC - minC) / maxC;

    // Smoothly protect saturated icons (flames, hearts, emeralds, potions, arrows)
    if (sat >= satThresh + satFeather) {
      out[i] = r;
      out[i + 1] = g;
      out[i + 2] = b;
      out[i + 3] = a;
      continue;
    }

    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b; // 0..255
    let mappedLuma: number;

    if (luma <= 18) {
      // Preserve crisp black outer borders
      mappedLuma = Math.max(0, luma * 0.45);
    } else if (luma < 85) {
      // Dark shadow lines (#555555)
      const t = (luma - 18) / (85 - 18);
      mappedLuma = 4 + (shadowTarget - 4) * t;
    } else if (luma < 155) {
      // Slot interiors (#8B8B8B = 139)
      const t = (luma - 85) / (155 - 85);
      mappedLuma = shadowTarget + (slotTarget - shadowTarget) * t;
    } else if (luma < 218) {
      // Main panel fills (#C6C6C6 = 198)
      const t = (luma - 155) / (218 - 155);
      mappedLuma = slotTarget + (panelTarget - slotTarget) * t;
    } else {
      // Top-left bevel highlights (#FFFFFF)
      const t = (luma - 218) / (255 - 218);
      mappedLuma = panelTarget + (highlightTarget - panelTarget) * t;
    }

    // Apply subtle theme tint while keeping very dark borders neutral
    const tintBlend = Math.min(1, mappedLuma / 42) * 0.45;
    let nr = mappedLuma * (1 - tintBlend) + mappedLuma * tintRatioR * tintBlend;
    let ng = mappedLuma * (1 - tintBlend) + mappedLuma * tintRatioG * tintBlend;
    let nb = mappedLuma * (1 - tintBlend) + mappedLuma * tintRatioB * tintBlend;

    // Optional subtle accent border tint on crisp highlight bevels
    if (opts.accentBorderEnabled && luma >= 225 && sat < 0.08) {
      const k = (opts.accentBorderStrength / 100) * 0.65;
      nr = nr * (1 - k) + accR * k;
      ng = ng * (1 - k) + accG * k;
      nb = nb * (1 - k) + accB * k;
    }

    // Feather blend near the saturation threshold to prevent harsh fringes
    const protectWeight =
      sat <= satThresh ? 0 : (sat - satThresh) / satFeather;
    out[i] = clampByte(nr * (1 - protectWeight) + r * protectWeight);
    out[i + 1] = clampByte(ng * (1 - protectWeight) + g * protectWeight);
    out[i + 2] = clampByte(nb * (1 - protectWeight) + b * protectWeight);
    out[i + 3] = a;
  }

  return { width, height, data: out };
}
