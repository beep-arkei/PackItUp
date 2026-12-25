import { describe, expect, it } from 'vitest';
import { buildPackMcmeta, parseVersionJson } from '../minecraftVersions';
import { buildDynamicTree, buildSubjectGroups, classifyAssetPath } from '../assetMeta';
import { validateAssets, validateMcmetaContent } from '../validation';
import { buildPackItUpDeltaBlob, loadPackItUpDelta } from '../projectArchive';
import { parseMinecraftText, stripMinecraftCodes } from '../minecraftText';
import type { AssetEntry, ProjectConfig, StoredBinary } from '../types';

describe('minecraftVersions', () => {
  it('parses legacy numeric pack_version', () => {
    const info = parseVersionJson(JSON.stringify({ id: '1.16.5', pack_version: 6 }));
    expect(info.versionName).toBe('1.16.5');
    expect(info.packFormat).toBe(6);
  });

  it('parses object pack_version.resource', () => {
    const info = parseVersionJson(
      JSON.stringify({ id: '1.21.4', pack_version: { resource: 46, data: 61 } })
    );
    expect(info.versionName).toBe('1.21.4');
    expect(info.packFormat).toBe(46);
  });

  it('parses modern resource_major/resource_minor', () => {
    const info = parseVersionJson(
      JSON.stringify({
        id: '1.21.9',
        pack_version: { resource_major: 69, resource_minor: 0 },
      })
    );
    expect(info.packFormat).toBe(69);
    expect(info.minFormat).toEqual([69, 0]);
    expect(info.maxFormat).toEqual([69, 0]);
  });

  it('builds modern pack.mcmeta with min_format/max_format', () => {
    const raw = buildPackMcmeta({
      description: '§6Hello',
      packFormat: 69,
      minFormat: [69, 0],
      maxFormat: [69, 0],
    });
    const parsed = JSON.parse(raw);
    expect(parsed.pack.min_format).toEqual([69, 0]);
    expect(parsed.pack.max_format).toEqual([69, 0]);
    expect(parsed.pack.description).toBe('§6Hello');
  });

  it('builds legacy pack.mcmeta with pack_format only', () => {
    const raw = buildPackMcmeta({ description: 'Classic', packFormat: 46 });
    const parsed = JSON.parse(raw);
    expect(parsed.pack.pack_format).toBe(46);
    expect(parsed.pack.min_format).toBeUndefined();
  });
});

describe('assetMeta', () => {
  it('classifies block textures, mob sounds, and models accurately', () => {
    const stone = classifyAssetPath('assets/minecraft/textures/block/grass_block_top.png');
    expect(stone.mediaType).toBe('texture');
    expect(stone.category).toBe('blocks');
    expect(stone.subject).toBe('grass_block');
    expect(stone.variant).toBe('top');
    expect(stone.checkResolution).toBe(true);

    const creeperSfx = classifyAssetPath('assets/minecraft/sounds/mob/creeper/say1.ogg');
    expect(creeperSfx.mediaType).toBe('audio');
    expect(creeperSfx.category).toBe('sounds');
    expect(creeperSfx.subject).toBe('creeper');

    const model = classifyAssetPath('assets/minecraft/models/block/oak_log.json');
    expect(model.mediaType).toBe('model');
    expect(model.category).toBe('models');
    expect(model.checkResolution).toBe(false);
  });

  it('groups assets dynamically and by subject', () => {
    const entries: AssetEntry[] = [
      {
        path: 'assets/minecraft/textures/entity/creeper/creeper.png',
        tags: classifyAssetPath('assets/minecraft/textures/entity/creeper/creeper.png'),
        status: 'completed',
        edited: true,
        source: 'edit',
        sizeBytes: 100,
      },
      {
        path: 'assets/minecraft/sounds/mob/creeper/say1.ogg',
        tags: classifyAssetPath('assets/minecraft/sounds/mob/creeper/say1.ogg'),
        status: 'vanilla',
        edited: false,
        source: 'vanilla',
        sizeBytes: 200,
      },
    ];

    const groups = buildSubjectGroups(entries);
    expect(groups.length).toBe(1);
    expect(groups[0].subject).toBe('creeper');
    expect(groups[0].completedCount).toBe(1);
    expect(groups[0].totalCount).toBe(2);

    const tree = buildDynamicTree(entries, ['mediaType', 'subject']);
    expect(tree.children.has('texture')).toBe(true);
    expect(tree.children.has('audio')).toBe(true);
  });
});

describe('validation', () => {
  it('flags resolution mismatch and accepts valid vertical strips', () => {
    const assets: AssetEntry[] = [
      {
        path: 'assets/minecraft/textures/block/stone.png',
        tags: classifyAssetPath('assets/minecraft/textures/block/stone.png'),
        status: 'vanilla',
        edited: false,
        source: 'vanilla',
        width: 32,
        height: 32,
        sizeBytes: 100,
      },
      {
        path: 'assets/minecraft/textures/block/water_still.png',
        tags: classifyAssetPath('assets/minecraft/textures/block/water_still.png'),
        status: 'vanilla',
        edited: false,
        source: 'vanilla',
        width: 16,
        height: 512,
        sizeBytes: 100,
      },
    ];
    const issues = validateAssets(assets, 16);
    expect(issues.length).toBe(1);
    expect(issues[0].path).toContain('stone.png');
    expect(issues[0].code).toBe('resolution-mismatch');
  });

  it('validates .mcmeta frame height and frametime', () => {
    const bad = validateMcmetaContent(
      'assets/minecraft/textures/block/lava.png.mcmeta',
      JSON.stringify({ animation: { frametime: 0, frames: [0, 5] } }),
      16,
      30
    );
    expect(bad.length).toBeGreaterThanOrEqual(2);
  });
});

describe('projectArchive delta round-trip', () => {
  it('stores only project.json and modified files inside edits/', async () => {
    const project: ProjectConfig = {
      id: 'p1',
      name: 'DeltaTest',
      description: '§aTest',
      versionName: '1.21.4',
      packFormat: 46,
      targetResolution: 16,
      enabledCategories: ['blocks'],
      baseMode: 'vanilla',
      jarId: 'jar_1',
      statuses: { 'assets/minecraft/textures/block/stone.png': 'completed' },
      customPaths: ['assets/minecraft/textures/block/stone.png'],
      createdAt: 1,
      updatedAt: 2,
    };
    const editBytes = new TextEncoder().encode('fake-edited-content').buffer;
    const edits = new Map<string, StoredBinary>([
      [
        'assets/minecraft/textures/block/stone.png',
        {
          key: 'p1::assets/minecraft/textures/block/stone.png',
          ownerId: 'p1',
          path: 'assets/minecraft/textures/block/stone.png',
          data: editBytes,
          mimeType: 'application/octet-stream',
          updatedAt: 2,
        },
      ],
    ]);

    const blob = await buildPackItUpDeltaBlob(project, edits);
    const file = new File([blob], 'DeltaTest.packitup', { type: 'application/zip' });
    const loaded = await loadPackItUpDelta(file);
    expect(loaded.project.name).toBe('DeltaTest');
    expect(loaded.edits.length).toBe(1);
    expect(loaded.edits[0].path).toBe('assets/minecraft/textures/block/stone.png');
  });
});

describe('minecraftText', () => {
  it('parses § color and formatting codes', () => {
    const spans = parseMinecraftText('§6§lGold Bold§r Normal');
    expect(spans.length).toBe(2);
    expect(spans[0]).toMatchObject({ text: 'Gold Bold', color: '#ffaa00', bold: true });
    expect(spans[1]).toMatchObject({ text: ' Normal', color: '#ffffff', bold: false });
    expect(stripMinecraftCodes('§6§lHi')).toBe('Hi');
  });
});
