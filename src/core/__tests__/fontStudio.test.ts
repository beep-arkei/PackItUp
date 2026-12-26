import { describe, expect, it } from 'vitest';
import {
  FONT_STUDIO_PATH,
  PUA_START,
  allocateNextPuaCodepoint,
  allocatePuaBlock,
  buildGridCharsRows,
  buildTellrawCommand,
  collectUsedCodepoints,
  extractBitmapGlyphEntries,
  formatCodepointEscape,
  formatCodepointHex,
  getFontResourceId,
  parseHexCodepoint,
  resolveFontTextureAssetPath,
  resolveFontTtfAssetPath,
  sanitizeFontFileSlug,
  validateFontJson,
  type MinecraftFontJson,
} from '../fontStudio';

describe('fontStudio core', () => {
  it('allocates collision-free PUA codepoints skipping bitmap and space providers', () => {
    const font: MinecraftFontJson = {
      providers: [
        {
          type: 'bitmap',
          file: 'minecraft:font/custom/icons.png',
          ascent: 7,
          height: 8,
          chars: ['\uE000\uE001', '\u0000\uE003'],
        },
        {
          type: 'space',
          advances: {
            '\uE002': -4,
          },
        },
      ],
    };

    const used = collectUsedCodepoints(font);
    expect(used.has(0xe000)).toBe(true);
    expect(used.has(0xe001)).toBe(true);
    expect(used.has(0xe002)).toBe(true);
    expect(used.has(0xe003)).toBe(true);
    expect(used.has(0)).toBe(false);

    expect(allocateNextPuaCodepoint(used, PUA_START)).toBe(0xe004);
    expect(allocatePuaBlock(used, 3, PUA_START)).toEqual([0xe004, 0xe005, 0xe006]);
  });

  it('formats, parses, and builds copy-ready /tellraw commands and sprite-sheet rows', () => {
    expect(FONT_STUDIO_PATH).toBe('__packitup__:font-studio');
    expect(formatCodepointEscape(0xe000)).toBe('\\uE000');
    expect(formatCodepointHex(0xe01a)).toBe('U+E01A');

    expect(parseHexCodepoint('E005')).toBe(0xe005);
    expect(parseHexCodepoint('0xE005')).toBe(0xe005);
    expect(parseHexCodepoint('U+e005')).toBe(0xe005);
    expect(parseHexCodepoint('\\uE005')).toBe(0xe005);
    expect(parseHexCodepoint('\uE005')).toBe(0xe005);
    expect(parseHexCodepoint('not-a-hex')).toBeNull();

    expect(getFontResourceId('assets/minecraft/font/default.json')).toBe('minecraft:default');
    expect(getFontResourceId('assets/minecraft/font/custom_icons.json')).toBe('minecraft:custom_icons');
    expect(buildTellrawCommand(0xe000, 'assets/minecraft/font/default.json')).toBe(
      '/tellraw @p {"text":"\\uE000","font":"minecraft:default"}'
    );

    const rows = buildGridCharsRows(2, 2, [0xe000, 0xe001, 0xe002]);
    expect(rows).toEqual(['\uE000\uE001', '\uE002\u0000']);
  });

  it('resolves asset paths, sanitizes slugs, and flattens bitmap glyph entries', () => {
    expect(sanitizeFontFileSlug('My Coin Icon!!.PNG')).toBe('my_coin_icon_.png');
    expect(resolveFontTextureAssetPath('minecraft:font/custom/coin.png')).toBe(
      'assets/minecraft/textures/font/custom/coin.png'
    );
    expect(resolveFontTtfAssetPath('minecraft:roboto.ttf')).toBe(
      'assets/minecraft/font/roboto.ttf'
    );

    const entries = extractBitmapGlyphEntries([
      {
        type: 'bitmap',
        file: 'minecraft:font/custom/sheet.png',
        ascent: 7,
        height: 9,
        chars: ['\uE010\uE011', '\uE012\u0000'],
      },
    ]);
    expect(entries).toHaveLength(3);
    expect(entries[0]).toMatchObject({ row: 0, col: 0, rows: 2, cols: 2, codepoint: 0xe010, ascent: 7, height: 9 });
    expect(entries[2]).toMatchObject({ row: 1, col: 0, codepoint: 0xe012 });
  });

  it('validates font JSON schema, ascent>height crashes, unequal rows, missing files, and duplicates', () => {
    const known = new Set([
      'assets/minecraft/textures/font/custom/coin.png',
      'assets/minecraft/font/myfont.ttf',
    ]);

    const validJson = JSON.stringify({
      providers: [
        { type: 'bitmap', file: 'minecraft:font/custom/coin.png', ascent: 7, height: 8, chars: ['\uE000'] },
        { type: 'ttf', file: 'minecraft:myfont.ttf', size: 11, oversample: 2, shift: [0, 0] },
        { type: 'space', advances: { '\uE001': -4 } },
      ],
    });
    expect(validateFontJson('assets/minecraft/font/default.json', validJson, known)).toEqual([]);

    const brokenJson = JSON.stringify({
      providers: [
        { type: 'bitmap', file: 'minecraft:font/custom/missing.png', ascent: 10, height: 8, chars: ['\uE000\uE001', '\uE002'] },
        { type: 'bitmap', file: 'minecraft:font/custom/coin.png', ascent: 7, height: 8, chars: ['\uE000'] },
        { type: 'ttf', file: 'minecraft:missing.ttf', size: 0, oversample: 0 },
      ],
    });
    const issues = validateFontJson('assets/minecraft/font/default.json', brokenJson, known);
    expect(issues.some((i) => i.severity === 'error' && i.message.includes('ascent (10) > height (8)'))).toBe(true);
    expect(issues.some((i) => i.severity === 'error' && i.message.includes('unequal or empty'))).toBe(true);
    expect(issues.some((i) => i.code === 'missing-texture')).toBe(true);
    expect(issues.some((i) => i.message.includes('Duplicate Unicode codepoint U+E000'))).toBe(true);
    expect(issues.some((i) => i.message.includes('missing font file'))).toBe(true);
    expect(issues.some((i) => i.message.includes('size must be > 0'))).toBe(true);
    expect(issues.some((i) => i.message.includes('oversample must be > 0'))).toBe(true);
  });
});
