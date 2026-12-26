/**
 * Pure Minecraft: Java Edition font JSON schema helpers, Private Use Area (PUA)
 * codepoint allocator, glyph flattening, and spec validator.
 *
 * Zero React/DOM dependencies and zero hardcoded/mock textures.
 */

import type { ValidationIssue } from './types';

export const FONT_STUDIO_PATH = '__packitup__:font-studio';

export const PUA_START = 0xe000;
export const PUA_END = 0xf8ff;

export interface BitmapFontProvider {
  type: 'bitmap';
  file: string;
  ascent: number;
  height?: number;
  chars: string[];
}

export interface TtfFontProvider {
  type: 'ttf';
  file: string;
  size?: number;
  oversample?: number;
  shift?: [number, number];
  skip?: string | string[];
}

export interface SpaceFontProvider {
  type: 'space';
  advances: Record<string, number>;
}

export interface GenericFontProvider {
  type: string;
  [key: string]: unknown;
}

export type FontProvider =
  | BitmapFontProvider
  | TtfFontProvider
  | SpaceFontProvider
  | GenericFontProvider;

export interface MinecraftFontJson {
  providers: FontProvider[];
}

export interface BitmapGlyphEntry {
  providerIndex: number;
  row: number;
  col: number;
  rows: number;
  cols: number;
  codepoint: number;
  char: string;
  file: string;
  texturePath: string;
  ascent: number;
  height: number;
}

export function isBitmapProvider(p: FontProvider): p is BitmapFontProvider {
  return p.type === 'bitmap';
}

export function isTtfProvider(p: FontProvider): p is TtfFontProvider {
  return p.type === 'ttf';
}

export function isSpaceProvider(p: FontProvider): p is SpaceFontProvider {
  return p.type === 'space';
}

/**
 * Sanitizes a user filename into a lowercase Minecraft resource-location safe slug.
 */
export function sanitizeFontFileSlug(rawName: string): string {
  const cleaned = rawName
    .toLowerCase()
    .replace(/\\/g, '/')
    .split('/')
    .pop()!
    .replace(/[^a-z0-9_.-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || 'custom';
}

/**
 * Converts a Minecraft font texture reference (e.g. `minecraft:font/custom/coin.png`)
 * to its pack asset path (`assets/minecraft/textures/font/custom/coin.png`).
 */
export function resolveFontTextureAssetPath(mcFile: string): string {
  const norm = mcFile.trim().replace(/\\/g, '/');
  if (!norm) return '';
  if (norm.startsWith('assets/')) return norm;
  const colonIdx = norm.indexOf(':');
  const ns = colonIdx >= 0 ? norm.slice(0, colonIdx) : 'minecraft';
  const rel = colonIdx >= 0 ? norm.slice(colonIdx + 1) : norm;
  const stripped = rel.replace(/^textures\//i, '');
  return `assets/${ns}/textures/${stripped}`;
}

/**
 * Converts a Minecraft TTF/OTF reference (e.g. `minecraft:myfont.ttf`)
 * to its pack asset path (`assets/minecraft/font/myfont.ttf`).
 */
export function resolveFontTtfAssetPath(mcFile: string): string {
  const norm = mcFile.trim().replace(/\\/g, '/');
  if (!norm) return '';
  if (norm.startsWith('assets/')) return norm;
  const colonIdx = norm.indexOf(':');
  const ns = colonIdx >= 0 ? norm.slice(0, colonIdx) : 'minecraft';
  const rel = colonIdx >= 0 ? norm.slice(colonIdx + 1) : norm;
  const stripped = rel.replace(/^font\//i, '');
  return `assets/${ns}/font/${stripped}`;
}

/**
 * Extracts Minecraft font resource ID from a pack file path (e.g. `assets/minecraft/font/default.json` -> `minecraft:default`).
 */
export function getFontResourceId(fontJsonPath: string): string {
  const norm = fontJsonPath.replace(/\\/g, '/');
  const match = norm.match(/^assets\/([^/]+)\/font\/(.+)\.json$/i);
  if (!match) return 'minecraft:default';
  return `${match[1]}:${match[2]}`;
}

/**
 * Collects all non-null Unicode codepoints currently assigned in bitmap and space providers.
 */
export function collectUsedCodepoints(fontJson: MinecraftFontJson): Set<number> {
  const used = new Set<number>();
  for (const p of fontJson.providers ?? []) {
    if (isBitmapProvider(p) && Array.isArray(p.chars)) {
      for (const row of p.chars) {
        if (typeof row !== 'string') continue;
        for (const ch of Array.from(row)) {
          const cp = ch.codePointAt(0);
          if (cp !== undefined && cp !== 0) {
            used.add(cp);
          }
        }
      }
    } else if (isSpaceProvider(p) && p.advances && typeof p.advances === 'object') {
      for (const key of Object.keys(p.advances)) {
        const cp = Array.from(key)[0]?.codePointAt(0);
        if (cp !== undefined && cp !== 0) {
          used.add(cp);
        }
      }
    }
  }
  return used;
}

/**
 * Finds the next collision-free Private Use Area (U+E000..U+F8FF) codepoint.
 */
export function allocateNextPuaCodepoint(
  used: Set<number>,
  start = PUA_START
): number | null {
  const safeStart = Math.max(PUA_START, Math.min(PUA_END, start));
  for (let cp = safeStart; cp <= PUA_END; cp++) {
    if (!used.has(cp)) return cp;
  }
  for (let cp = PUA_START; cp < safeStart; cp++) {
    if (!used.has(cp)) return cp;
  }
  return null;
}

/**
 * Allocates `count` collision-free PUA codepoints in ascending order without mutating `used`.
 */
export function allocatePuaBlock(
  used: Set<number>,
  count: number,
  start = PUA_START
): number[] {
  const out: number[] = [];
  const temp = new Set(used);
  let cursor = start;
  for (let i = 0; i < count; i++) {
    const next = allocateNextPuaCodepoint(temp, cursor);
    if (next === null) break;
    out.push(next);
    temp.add(next);
    cursor = next + 1;
  }
  return out;
}

/**
 * Formats a Unicode codepoint as a JSON escape string (e.g. `0xE000` -> `\\uE000`).
 */
export function formatCodepointEscape(cp: number): string {
  if (cp <= 0xffff) {
    return `\\u${cp.toString(16).toUpperCase().padStart(4, '0')}`;
  }
  const offset = cp - 0x10000;
  const high = 0xd800 + (offset >> 10);
  const low = 0xdc00 + (offset & 0x3ff);
  return `\\u${high.toString(16).toUpperCase().padStart(4, '0')}\\u${low.toString(16).toUpperCase().padStart(4, '0')}`;
}

/**
 * Formats a Unicode codepoint as `U+E000`.
 */
export function formatCodepointHex(cp: number): string {
  return `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`;
}

/**
 * Parses `E000`, `0xE000`, `U+E000`, `\uE000`, or a single pasted Unicode character into its codepoint.
 */
export function parseHexCodepoint(input: string): number | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const escaped = trimmed.match(/^(?:\\u|U\+|0x)([0-9a-fA-F]{1,6})$/i);
  if (escaped) {
    const val = parseInt(escaped[1], 16);
    if (val >= 0 && val <= 0x10ffff) return val;
    return null;
  }

  if (/^[0-9a-fA-F]{4,6}$/.test(trimmed)) {
    const val = parseInt(trimmed, 16);
    if (val >= 0 && val <= 0x10ffff) return val;
    return null;
  }

  const chars = Array.from(trimmed);
  if (chars.length === 1) {
    const cp = chars[0].codePointAt(0);
    return cp !== undefined ? cp : null;
  }

  return null;
}

/**
 * Builds a copy-ready Minecraft `/tellraw` test command for a glyph codepoint and font JSON path.
 */
export function buildTellrawCommand(cp: number, fontJsonPath: string): string {
  const fontId = getFontResourceId(fontJsonPath);
  const esc = formatCodepointEscape(cp);
  return `/tellraw @p {"text":"${esc}","font":"${fontId}"}`;
}

/**
 * Builds `rows` equal-length strings of `cols` Unicode codepoints (padding remaining cells with `\u0000`).
 */
export function buildGridCharsRows(cols: number, rows: number, codepoints: number[]): string[] {
  const safeCols = Math.max(1, Math.min(32, Math.floor(cols)));
  const safeRows = Math.max(1, Math.min(32, Math.floor(rows)));
  const out: string[] = [];
  for (let r = 0; r < safeRows; r++) {
    let line = '';
    for (let c = 0; c < safeCols; c++) {
      const idx = r * safeCols + c;
      const cp = codepoints[idx];
      line += cp !== undefined && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '\u0000';
    }
    out.push(line);
  }
  return out;
}

/**
 * Flattens all bitmap providers into individual glyph entries for the live sandbox & emoji palette.
 */
export function extractBitmapGlyphEntries(providers: FontProvider[]): BitmapGlyphEntry[] {
  const entries: BitmapGlyphEntry[] = [];
  providers.forEach((p, providerIndex) => {
    if (!isBitmapProvider(p) || !Array.isArray(p.chars) || !p.file) return;
    const rows = p.chars.length;
    const texturePath = resolveFontTextureAssetPath(p.file);
    const height = typeof p.height === 'number' && Number.isFinite(p.height) ? p.height : 8;
    const ascent = typeof p.ascent === 'number' && Number.isFinite(p.ascent) ? p.ascent : 7;

    for (let r = 0; r < rows; r++) {
      const chars = Array.from(typeof p.chars[r] === 'string' ? p.chars[r] : '');
      const cols = chars.length;
      for (let c = 0; c < cols; c++) {
        const ch = chars[c];
        const cp = ch.codePointAt(0);
        if (cp === undefined || cp === 0) continue;
        entries.push({
          providerIndex,
          row: r,
          col: c,
          rows,
          cols,
          codepoint: cp,
          char: ch,
          file: p.file,
          texturePath,
          ascent,
          height,
        });
      }
    }
  });
  return entries;
}

/**
 * Validates a Minecraft font JSON file against spec constraints that cause silent rejections
 * or broken glyphs in-game:
 * - Malformed JSON or missing `providers` array
 * - `bitmap.ascent > bitmap.height` (Minecraft rejects the provider!)
 * - Empty `chars` or unequal row lengths
 * - Missing referenced `.png` / `.ttf` / `.otf` files (when `knownAssetPaths` is provided)
 * - Duplicate Unicode codepoints across bitmap & space providers
 */
export function validateFontJson(
  path: string,
  rawJson: string,
  knownAssetPaths?: Set<string>
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    // Generic JSON syntax error is handled by validateJsonText
    return issues;
  }

  if (!parsed || typeof parsed !== 'object' || !Array.isArray((parsed as MinecraftFontJson).providers)) {
    issues.push({
      id: `font-schema:${path}`,
      path,
      severity: 'error',
      code: 'invalid-font',
      message: 'Font JSON must contain a top-level "providers" array.',
    });
    return issues;
  }

  const providers = (parsed as MinecraftFontJson).providers;
  const codepointOwners = new Map<number, number[]>();
  const recordCp = (cp: number, providerIdx: number) => {
    if (cp === 0) return;
    const list = codepointOwners.get(cp);
    if (list) {
      if (!list.includes(providerIdx)) list.push(providerIdx);
    } else {
      codepointOwners.set(cp, [providerIdx]);
    }
  };

  providers.forEach((p, idx) => {
    if (!p || typeof p !== 'object' || typeof p.type !== 'string') {
      issues.push({
        id: `font-provider:${path}:${idx}`,
        path,
        severity: 'error',
        code: 'invalid-font',
        message: `Font provider #${idx + 1} is missing a valid "type" field.`,
      });
      return;
    }

    if (isBitmapProvider(p)) {
      const height = typeof p.height === 'number' ? p.height : 8;
      const ascent = typeof p.ascent === 'number' ? p.ascent : 0;

      if (ascent > height) {
        issues.push({
          id: `font-ascent:${path}:${idx}`,
          path,
          severity: 'error',
          code: 'invalid-font',
          message: `Bitmap provider #${idx + 1} has ascent (${ascent}) > height (${height}), which causes Minecraft to reject the font provider.`,
        });
      }

      if (!p.file || typeof p.file !== 'string') {
        issues.push({
          id: `font-file:${path}:${idx}`,
          path,
          severity: 'error',
          code: 'invalid-font',
          message: `Bitmap provider #${idx + 1} is missing its "file" texture reference.`,
        });
      } else if (knownAssetPaths && knownAssetPaths.size > 0) {
        const texPath = resolveFontTextureAssetPath(p.file).toLowerCase();
        if (!knownAssetPaths.has(texPath)) {
          issues.push({
            id: `font-missing-tex:${path}:${idx}`,
            path,
            severity: 'warning',
            code: 'missing-texture',
            message: `Bitmap provider #${idx + 1} references missing texture "${p.file}".`,
          });
        }
      }

      if (!Array.isArray(p.chars) || p.chars.length === 0) {
        issues.push({
          id: `font-chars:${path}:${idx}`,
          path,
          severity: 'error',
          code: 'invalid-font',
          message: `Bitmap provider #${idx + 1} must define a non-empty "chars" array.`,
        });
      } else {
        const lengths = p.chars.map((r) => (typeof r === 'string' ? Array.from(r).length : -1));
        const expected = lengths[0];
        if (expected <= 0 || lengths.some((l) => l !== expected)) {
          issues.push({
            id: `font-chars-len:${path}:${idx}`,
            path,
            severity: 'error',
            code: 'invalid-font',
            message: `Bitmap provider #${idx + 1} has unequal or empty "chars" row lengths (${lengths.join(', ')}).`,
          });
        }
        for (const row of p.chars) {
          if (typeof row !== 'string') continue;
          for (const ch of Array.from(row)) {
            const cp = ch.codePointAt(0);
            if (cp !== undefined) recordCp(cp, idx);
          }
        }
      }
    } else if (isTtfProvider(p)) {
      if (!p.file || typeof p.file !== 'string') {
        issues.push({
          id: `font-ttf-file:${path}:${idx}`,
          path,
          severity: 'error',
          code: 'invalid-font',
          message: `TTF provider #${idx + 1} is missing its "file" path.`,
        });
      } else if (knownAssetPaths && knownAssetPaths.size > 0) {
        const fontPath = resolveFontTtfAssetPath(p.file).toLowerCase();
        if (!knownAssetPaths.has(fontPath)) {
          issues.push({
            id: `font-missing-ttf:${path}:${idx}`,
            path,
            severity: 'warning',
            code: 'invalid-font',
            message: `TTF provider #${idx + 1} references missing font file "${p.file}".`,
          });
        }
      }
      if (p.size !== undefined && (typeof p.size !== 'number' || p.size <= 0)) {
        issues.push({
          id: `font-ttf-size:${path}:${idx}`,
          path,
          severity: 'warning',
          code: 'invalid-font',
          message: `TTF provider #${idx + 1} size must be > 0.`,
        });
      }
      if (p.oversample !== undefined && (typeof p.oversample !== 'number' || p.oversample <= 0)) {
        issues.push({
          id: `font-ttf-oversample:${path}:${idx}`,
          path,
          severity: 'warning',
          code: 'invalid-font',
          message: `TTF provider #${idx + 1} oversample must be > 0.`,
        });
      }
    } else if (isSpaceProvider(p) && p.advances && typeof p.advances === 'object') {
      for (const key of Object.keys(p.advances)) {
        const cp = Array.from(key)[0]?.codePointAt(0);
        if (cp !== undefined) recordCp(cp, idx);
      }
    }
  });

  // Flag duplicate codepoints across providers
  let dupCount = 0;
  for (const [cp, owners] of codepointOwners.entries()) {
    if (owners.length > 1) {
      dupCount++;
      if (dupCount <= 12) {
        issues.push({
          id: `font-dup:${path}:${cp}`,
          path,
          severity: 'warning',
          code: 'invalid-font',
          message: `Duplicate Unicode codepoint ${formatCodepointHex(cp)} defined in providers ${owners.map((o) => `#${o + 1}`).join(', ')}.`,
        });
      }
    }
  }
  if (dupCount > 12) {
    issues.push({
      id: `font-dup-more:${path}`,
      path,
      severity: 'warning',
      code: 'invalid-font',
      message: `${dupCount - 12} additional duplicate Unicode codepoints detected in this font.`,
    });
  }

  return issues;
}
