import { describe, expect, it } from 'vitest';
import {
  computeChangelogDiff,
  formatChangelog,
  hashArrayBuffer,
} from '../changelogGenerator';
import { encodeAnimatedGif } from '../gifEncoder';
import { decodePngRgba, encodePngRgba } from '../pngCodec';
import { formatBytes, optimizePngBuffer } from '../pngOptimizer';
import type { ProjectConfig, StoredBinary } from '../types';

function injectTextChunk(pngBuf: ArrayBuffer, keyword: string, text: string): ArrayBuffer {
  const bytes = new Uint8Array(pngBuf);
  const keyBytes = new TextEncoder().encode(keyword);
  const textBytes = new TextEncoder().encode(text);
  const payload = new Uint8Array(keyBytes.length + 1 + textBytes.length);
  payload.set(keyBytes, 0);
  payload[keyBytes.length] = 0;
  payload.set(textBytes, keyBytes.length + 1);

  const chunk = new Uint8Array(12 + payload.length);
  const dv = new DataView(chunk.buffer);
  dv.setUint32(0, payload.length, false);
  chunk[4] = 't'.charCodeAt(0);
  chunk[5] = 'E'.charCodeAt(0);
  chunk[6] = 'X'.charCodeAt(0);
  chunk[7] = 't'.charCodeAt(0);
  chunk.set(payload, 8);
  // Dummy CRC (decoder ignores ancillary tEXt chunks)
  dv.setUint32(8 + payload.length, 0, false);

  // Insert right before trailing IEND (12 bytes)
  const insertAt = bytes.length - 12;
  const out = new Uint8Array(bytes.length + chunk.length);
  out.set(bytes.subarray(0, insertAt), 0);
  out.set(chunk, insertAt);
  out.set(bytes.subarray(insertAt), insertAt + chunk.length);
  return out.buffer;
}

function getPngColorType(buf: ArrayBuffer): number {
  return new Uint8Array(buf)[25];
}

function hasTextChunk(buf: ArrayBuffer): boolean {
  const b = new Uint8Array(buf);
  const view = new DataView(buf);
  let pos = 8;
  while (pos + 8 <= b.length) {
    const len = view.getUint32(pos, false);
    const type = String.fromCharCode(b[pos + 4], b[pos + 5], b[pos + 6], b[pos + 7]);
    if (type === 'tEXt') return true;
    pos += 12 + len;
  }
  return false;
}

describe('pngOptimizer (lossless)', () => {
  it('strips ancillary metadata, selects indexed PLTE+tRNS for <=256 colors, and preserves exact RGBA including alpha=0 RGB', async () => {
    const w = 16;
    const h = 16;
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const o = (y * w + x) * 4;
        if ((x + y) % 4 === 0) {
          // Hidden emissive RGB at alpha=0
          rgba[o] = 220;
          rgba[o + 1] = 40;
          rgba[o + 2] = 255;
          rgba[o + 3] = 0;
        } else if (x < 8) {
          rgba[o] = 60;
          rgba[o + 1] = 190;
          rgba[o + 2] = 110;
          rgba[o + 3] = 255;
        } else {
          rgba[o] = 30;
          rgba[o + 1] = 30;
          rgba[o + 2] = 35;
          rgba[o + 3] = 200;
        }
      }
    }

    const basePng = await encodePngRgba(w, h, rgba);
    const bloated = injectTextChunk(basePng, 'Comment', 'A'.repeat(240));
    expect(hasTextChunk(bloated)).toBe(true);

    const opt = await optimizePngBuffer(bloated, 'assets/minecraft/textures/block/custom.png');
    expect(opt.optimizedBytes).toBeLessThan(opt.originalBytes);
    expect(hasTextChunk(opt.buffer)).toBe(false);
    expect(getPngColorType(opt.buffer)).toBe(3); // Indexed PLTE+tRNS

    // Verify 100% bit-exact lossless pixel reconstruction
    const dec = await decodePngRgba(opt.buffer);
    expect(dec).not.toBeNull();
    expect(Array.from(dec!.data)).toEqual(Array.from(rgba));
    expect(dec!.hasZeroAlphaRgb).toBe(true);
  });

  it('skips palette indexing on LabPBR _n/_s maps when skipPbrPalette is true', async () => {
    const rgba = new Uint8ClampedArray(8 * 8 * 4);
    for (let i = 0; i < 64; i++) {
      rgba[i * 4] = 128;
      rgba[i * 4 + 1] = 128;
      rgba[i * 4 + 2] = 255;
      rgba[i * 4 + 3] = i % 2 === 0 ? 255 : 220;
    }
    const basePng = await encodePngRgba(8, 8, rgba);
    const bloated = injectTextChunk(basePng, 'Software', 'Editor'.repeat(30));

    const opt = await optimizePngBuffer(bloated, 'assets/minecraft/textures/block/diamond_ore_n.png', {
      skipPbrPalette: true,
    });
    expect(opt.optimizedBytes).toBeLessThan(opt.originalBytes);
    expect(getPngColorType(opt.buffer)).not.toBe(3);
    expect(hasTextChunk(opt.buffer)).toBe(false);
    expect(formatBytes(1536)).toBe('1.5 KB');
  });
});

describe('changelogGenerator', () => {
  const project: ProjectConfig = {
    id: 'p1',
    name: 'TestPack',
    description: 'desc',
    versionName: '1.21.4',
    packFormat: 46,
    targetResolution: 32,
    enabledCategories: ['blocks', 'items', 'sounds'],
    baseMode: 'vanilla',
    jarId: 'j1',
    statuses: {},
    customPaths: [],
    createdAt: 0,
    updatedAt: 0,
  };

  function bin(path: string, content: string): StoredBinary {
    return {
      key: `p1::${path}`,
      ownerId: 'p1',
      path,
      data: new TextEncoder().encode(content).buffer,
      mimeType: 'application/octet-stream',
      updatedAt: 0,
    };
  }

  it('groups edits by domain, folds LabPBR maps under parent texture, and diffs snapshots', () => {
    const edits = new Map<string, StoredBinary>([
      ['assets/minecraft/textures/block/diamond_ore.png', bin('assets/minecraft/textures/block/diamond_ore.png', 'v2')],
      ['assets/minecraft/textures/block/diamond_ore_n.png', bin('assets/minecraft/textures/block/diamond_ore_n.png', 'n2')],
      ['assets/minecraft/textures/block/diamond_ore_s.png', bin('assets/minecraft/textures/block/diamond_ore_s.png', 's2')],
      ['assets/minecraft/textures/item/emerald.png', bin('assets/minecraft/textures/item/emerald.png', 'new')],
    ]);

    const prev = new Map<string, string>([
      ['assets/minecraft/textures/block/diamond_ore.png', hashArrayBuffer(new TextEncoder().encode('v1').buffer)],
      ['assets/minecraft/textures/block/removed_block.png', hashArrayBuffer(new TextEncoder().encode('old').buffer)],
    ]);

    const diff = computeChangelogDiff(edits, new Set(), prev);
    expect(diff.hasPreviousSnapshot).toBe(true);
    expect(diff.modified.map((e) => e.path)).toContain('assets/minecraft/textures/block/diamond_ore.png');
    expect(diff.removed.map((e) => e.path)).toContain('assets/minecraft/textures/block/removed_block.png');
    expect(diff.added.map((e) => e.path)).toContain('assets/minecraft/textures/item/emerald.png');

    // Without previous snapshot, PBR maps fold neatly under diamond_ore.png
    const vanillaDiff = computeChangelogDiff(edits, new Set(['assets/minecraft/textures/block/diamond_ore.png']));
    const md = formatChangelog(vanillaDiff, project, {
      format: 'modrinth',
      versionLabel: '2.0.0',
      includeFilePaths: true,
      groupPbrUnderParent: true,
      includeMetadataHeader: true,
    });
    expect(md).toContain('## TestPack — v2.0.0');
    expect(md).toContain('LabPBR _n, _s');
    expect(md).toContain('#### Blocks (1)');

    const html = formatChangelog(diff, project, {
      format: 'curseforge-html',
      versionLabel: '2.0.0',
      includeFilePaths: false,
      groupPbrUnderParent: true,
      includeMetadataHeader: true,
    });
    expect(html).toContain('<h2>TestPack — v2.0.0</h2>');
    expect(html).toContain('<h3>Removed</h3>');

    const bb = formatChangelog(diff, project, {
      format: 'curseforge-bbcode',
      versionLabel: '2.0.0',
      includeFilePaths: false,
      groupPbrUnderParent: false,
      includeMetadataHeader: false,
    });
    expect(bb).toContain('[list]');

    const discord = formatChangelog(diff, project, {
      format: 'discord',
      versionLabel: '2.0.0',
      includeFilePaths: false,
      groupPbrUnderParent: true,
      includeMetadataHeader: true,
    });
    expect(discord).toContain('**TestPack v2.0.0**');
  });
});

describe('gifEncoder', () => {
  it('encodes multi-frame transparent RGBA buffers to a valid GIF89a with NETSCAPE2.0 loop', () => {
    const f1 = new Uint8ClampedArray(8 * 8 * 4);
    const f2 = new Uint8ClampedArray(8 * 8 * 4);
    for (let i = 0; i < 64; i++) {
      const o = i * 4;
      f1[o] = 217;
      f1[o + 1] = 155;
      f1[o + 2] = 56;
      f1[o + 3] = i < 32 ? 255 : 0;

      f2[o] = 62;
      f2[o + 1] = 166;
      f2[o + 2] = 107;
      f2[o + 3] = i >= 32 ? 255 : 0;
    }

    const gif = encodeAnimatedGif([f1, f2], 8, 8, { fps: 15, transparent: true, loop: 0 });
    const header = String.fromCharCode(...gif.subarray(0, 6));
    expect(header).toBe('GIF89a');
    expect(gif[gif.length - 1]).toBe(0x3b); // GIF trailer
    const ascii = String.fromCharCode(...gif.subarray(0, Math.min(gif.length, 900)));
    expect(ascii).toContain('NETSCAPE2.0');
  });
});
