import { describe, expect, it } from 'vitest';
import {
  parseMinecraftAssetIndexJson,
  pickPreferredIndexId,
} from '../assetIndexLoader';
import { classifyAssetPath } from '../assetMeta';
import { getCloneCompatibilityGroup, rankSimilarAssets } from '../cloneMatch';
import { shouldDefaultMonoForPath, formatTimecode } from '../../components/editors/audio/studioTypes';
import {
  applyBitcrusherSamples,
  downmixChannelsToMono,
  normalizeChannelsPeak,
  reverseSamples,
} from '../../components/editors/audio/fxEngine';
import type { AssetEntry } from '../types';

describe('assetIndexLoader', () => {
  it('parses only minecraft/sounds/*.ogg and minecraft/sounds.json with valid SHA-1 hashes', () => {
    const raw = JSON.stringify({
      objects: {
        'minecraft/sounds/ambient/weather/rain1.ogg': {
          hash: 'abcdef0123456789abcdef0123456789abcdef01',
          size: 12345,
        },
        'minecraft/sounds.json': {
          hash: '1111111111111111111111111111111111111111',
          size: 98765,
        },
        'minecraft/lang/en_us.json': {
          hash: '2222222222222222222222222222222222222222',
          size: 4567,
        },
        'minecraft/sounds/bad_hash.ogg': {
          hash: 'not-a-sha1',
          size: 100,
        },
      },
    });
    const entries = parseMinecraftAssetIndexJson(raw);
    expect(entries.length).toBe(2);
    expect(entries.map((e) => e.path)).toEqual([
      'assets/minecraft/sounds.json',
      'assets/minecraft/sounds/ambient/weather/rain1.ogg',
    ]);
  });

  it('picks preferred index ID or newest numeric index', () => {
    expect(pickPreferredIndexId(['17', '24', '5'], '17')).toBe('17');
    expect(pickPreferredIndexId(['17', '24', '5'], '99')).toBe('24');
    expect(pickPreferredIndexId([], '17')).toBeNull();
  });
});

describe('assetMeta SFX domains & mob aliases', () => {
  it('normalizes endermen sound subject to enderman to group with textures', () => {
    const sound = classifyAssetPath('assets/minecraft/sounds/mob/endermen/stare.ogg');
    expect(sound.domain).toBe('Mobs / Entities');
    expect(sound.subject).toBe('enderman');
    expect(sound.category).toBe('sounds');

    const rain = classifyAssetPath('assets/minecraft/sounds/ambient/weather/rain1.ogg');
    expect(rain.domain).toBe('Environment / Weather');
    expect(rain.category).toBe('sounds');

    const dig = classifyAssetPath('assets/minecraft/sounds/dig/stone1.ogg');
    expect(dig.domain).toBe('Blocks & World');

    const ui = classifyAssetPath('assets/minecraft/sounds/ui/button/click.ogg');
    expect(ui.domain).toBe('Items, Player & UI');

    const disc = classifyAssetPath('assets/minecraft/sounds/records/cat.ogg');
    expect(disc.domain).toBe('Music & Discs');
    expect(disc.category).toBe('music');
  });
});

describe('cloneMatch', () => {
  const mk = (path: string): AssetEntry => ({
    path,
    tags: classifyAssetPath(path),
    status: 'vanilla',
    edited: false,
    source: 'vanilla',
    sizeBytes: 1000,
  });

  it('groups compatible types and ranks rain2-4 ahead of unrelated sounds', () => {
    const target = 'assets/minecraft/sounds/ambient/weather/rain1.ogg';
    const assets = [
      mk(target),
      mk('assets/minecraft/sounds/ambient/weather/rain2.ogg'),
      mk('assets/minecraft/sounds/ambient/weather/rain3.ogg'),
      mk('assets/minecraft/sounds/ambient/weather/thunder1.ogg'),
      mk('assets/minecraft/sounds/mob/creeper/say1.ogg'),
      mk('assets/minecraft/textures/block/stone.png'),
    ];
    const ranked = rankSimilarAssets(target, assets);
    expect(ranked.group).toBe('audio');
    expect(ranked.compatible.some((a) => a.path.endsWith('.png'))).toBe(false);
    expect(ranked.related[0].path).toContain('rain2.ogg');
    expect(ranked.related[1].path).toContain('rain3.ogg');
    expect(getCloneCompatibilityGroup('assets/minecraft/models/block/stone.json')).toBe('model');
  });
});

describe('audio studio helpers & DSP', () => {
  it('defaults positional 3D SFX to Mono and music/records/UI to Stereo', () => {
    expect(shouldDefaultMonoForPath('assets/minecraft/sounds/ambient/weather/rain1.ogg')).toBe(true);
    expect(shouldDefaultMonoForPath('assets/minecraft/sounds/mob/creeper/hurt1.ogg')).toBe(true);
    expect(shouldDefaultMonoForPath('assets/minecraft/sounds/music/game/calm1.ogg')).toBe(false);
    expect(shouldDefaultMonoForPath('assets/minecraft/sounds/records/cat.ogg')).toBe(false);
    expect(shouldDefaultMonoForPath('assets/minecraft/sounds/ui/button/click.ogg')).toBe(false);
    expect(formatTimecode(65.432)).toBe('01:05.432');
  });

  it('reverses, normalizes, downmixes mono, and applies bitcrusher cleanly', () => {
    const samples = new Float32Array([0.1, 0.2, 0.5, -0.2]);
    expect(Array.from(reverseSamples(samples))).toEqual(Array.from(new Float32Array([-0.2, 0.5, 0.2, 0.1])));

    const norm = normalizeChannelsPeak([new Float32Array([0.25, -0.5])], -1);
    const maxAbs = Math.max(...Array.from(norm[0]).map(Math.abs));
    expect(maxAbs).toBeCloseTo(Math.pow(10, -1 / 20), 2);

    const mono = downmixChannelsToMono([
      new Float32Array([1, 0]),
      new Float32Array([0, 1]),
    ]);
    expect(mono[0]).toBeCloseTo(0.5);
    expect(mono[1]).toBeCloseTo(0.5);

    const crushed = applyBitcrusherSamples(new Float32Array([0.33, 0.67, 0.89, 0.99]), 4, 2, 100);
    expect(crushed[0]).toBe(crushed[1]); // held sample pair
    expect(crushed[2]).toBe(crushed[3]);
  });
});
