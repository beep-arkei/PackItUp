import { describe, expect, it } from 'vitest';
import {
  analyzeMergeStack,
  compileMergedStack,
  computeLineDiff,
  type MergeFileEntry,
  type MergePackLayer,
} from '../packMerger';
import { analyzePackUpgrade, executePackUpgrade } from '../packUpgrader';
import { encodePngRgba } from '../pngCodec';
import type { AssetCategory, ProjectConfig, StoredBinary } from '../types';

function makeMergeEntry(
  path: string,
  data: ArrayBuffer | string,
  category: AssetCategory,
  mimeType = 'application/octet-stream'
): MergeFileEntry {
  const buf = typeof data === 'string' ? new TextEncoder().encode(data).buffer : data;
  return { path, data: buf, mimeType, category };
}

function makeLayer(
  id: string,
  name: string,
  entries: MergeFileEntry[],
  enabledCategories: AssetCategory[] = [
    'blocks',
    'items',
    'entities',
    'particles',
    'gui',
    'environment',
    'sounds',
    'music',
    'models',
    'lang',
  ]
): MergePackLayer {
  const files = new Map<string, MergeFileEntry>();
  for (const e of entries) files.set(e.path, e);
  return {
    id,
    name,
    sourceKind: 'zip',
    files,
    enabledCategories: new Set(enabledCategories),
  };
}

function makeStored(path: string, data: ArrayBuffer | string, mimeType = 'application/octet-stream'): StoredBinary {
  const buf = typeof data === 'string' ? new TextEncoder().encode(data).buffer : data;
  return {
    key: `proj::${path}`,
    ownerId: 'proj',
    path,
    data: buf,
    mimeType,
    updatedAt: 1,
  };
}

describe('packMerger', () => {
  it('detects conflicts, respects scope filters, and smart deep-merges JSON & TXT', () => {
    const texA = new Uint8Array([1, 2, 3, 4]).buffer;
    const texB = new Uint8Array([9, 8, 7, 6]).buffer;

    const layerTop = makeLayer(
      'top',
      'Pack A',
      [
        makeMergeEntry('assets/minecraft/textures/block/stone.png', texA, 'blocks', 'image/png'),
        makeMergeEntry(
          'assets/minecraft/lang/en_us.json',
          JSON.stringify({ 'block.a': 'Top A', 'block.shared': 'Winner Top' }),
          'lang',
          'application/json'
        ),
        makeMergeEntry(
          'assets/minecraft/texts/splashes.txt',
          'Top Splash\nShared Splash',
          'lang',
          'text/plain'
        ),
        makeMergeEntry('assets/minecraft/textures/gui/ignored.png', texA, 'gui', 'image/png'),
      ],
      ['blocks', 'lang'] // gui filtered out
    );

    const layerBot = makeLayer('bot', 'Pack B', [
      makeMergeEntry('assets/minecraft/textures/block/stone.png', texB, 'blocks', 'image/png'),
      makeMergeEntry(
        'assets/minecraft/lang/en_us.json',
        JSON.stringify({ 'block.b': 'Bot B', 'block.shared': 'Overridden Bot' }),
        'lang',
        'application/json'
      ),
      makeMergeEntry(
        'assets/minecraft/texts/splashes.txt',
        'Shared Splash\nBot Splash',
        'lang',
        'text/plain'
      ),
      makeMergeEntry('assets/minecraft/textures/gui/ignored.png', texB, 'gui', 'image/png'),
    ]);

    const analysis = analyzeMergeStack([layerTop, layerBot]);
    expect(analysis.conflicts.map((c) => c.path)).toEqual([
      'assets/minecraft/lang/en_us.json',
      'assets/minecraft/texts/splashes.txt',
      'assets/minecraft/textures/block/stone.png',
    ]);

    const compiled = compileMergedStack([layerTop, layerBot], {
      'assets/minecraft/textures/block/stone.png': { mode: 'pick', layerId: 'bot' },
      'assets/minecraft/lang/en_us.json': { mode: 'smart-merge' },
      'assets/minecraft/texts/splashes.txt': { mode: 'smart-merge' },
    });

    expect(compiled.stats.deepMerged).toBe(2);
    expect(new Uint8Array(compiled.files.get('assets/minecraft/textures/block/stone.png')!.data)).toEqual(
      new Uint8Array([9, 8, 7, 6])
    );

    const mergedLang = JSON.parse(
      new TextDecoder().decode(compiled.files.get('assets/minecraft/lang/en_us.json')!.data)
    );
    expect(mergedLang).toEqual({
      'block.a': 'Top A',
      'block.b': 'Bot B',
      'block.shared': 'Winner Top',
    });

    const mergedSplashes = new TextDecoder().decode(
      compiled.files.get('assets/minecraft/texts/splashes.txt')!.data
    );
    expect(mergedSplashes.split('\n')).toEqual(['Top Splash', 'Shared Splash', 'Bot Splash']);

    // GUI came only from Pack B because Pack A filtered GUI out
    expect(new Uint8Array(compiled.files.get('assets/minecraft/textures/gui/ignored.png')!.data)).toEqual(
      new Uint8Array([9, 8, 7, 6])
    );
  });

  it('computes accurate line diffs', () => {
    const diff = computeLineDiff('a\nb\nc', 'a\nB\nc');
    expect(diff.some((d) => d.kind === 'remove' && d.text === 'b')).toBe(true);
    expect(diff.some((d) => d.kind === 'add' && d.text === 'B')).toBe(true);
  });
});

describe('packUpgrader', () => {
  it('runs dry-run analysis and migrates a legacy pack to 1.21.4+ / 26.x cleanly', async () => {
    const atlasData = new Uint8ClampedArray(256 * 256 * 4);
    atlasData[3] = 255;
    atlasData[0] = 200;
    const widgetsPng = await encodePngRgba(256, 256, atlasData);
    const iconsPng = await encodePngRgba(256, 256, atlasData);

    const edits = new Map<string, StoredBinary>([
      ['pack.mcmeta', makeStored('pack.mcmeta', JSON.stringify({ pack: { pack_format: 3, description: 'Old' } }), 'application/json')],
      ['assets/minecraft/textures/blocks/planks_oak.png', makeStored('assets/minecraft/textures/blocks/planks_oak.png', widgetsPng, 'image/png')],
      ['assets/minecraft/textures/items/sword_diamond.png', makeStored('assets/minecraft/textures/items/sword_diamond.png', widgetsPng, 'image/png')],
      ['assets/minecraft/textures/gui/widgets.png', makeStored('assets/minecraft/textures/gui/widgets.png', widgetsPng, 'image/png')],
      ['assets/minecraft/textures/gui/icons.png', makeStored('assets/minecraft/textures/gui/icons.png', iconsPng, 'image/png')],
      ['assets/minecraft/textures/models/armor/diamond_layer_1.png', makeStored('assets/minecraft/textures/models/armor/diamond_layer_1.png', widgetsPng, 'image/png')],
      ['assets/minecraft/textures/models/armor/diamond_layer_2.png', makeStored('assets/minecraft/textures/models/armor/diamond_layer_2.png', widgetsPng, 'image/png')],
      ['assets/minecraft/textures/entity/elytra.png', makeStored('assets/minecraft/textures/entity/elytra.png', widgetsPng, 'image/png')],
      [
        'assets/minecraft/models/item/diamond_sword.json',
        makeStored(
          'assets/minecraft/models/item/diamond_sword.json',
          JSON.stringify({
            parent: 'minecraft:item/handheld',
            overrides: [{ predicate: { custom_model_data: 101 }, model: 'item/custom_blade' }],
          }),
          'application/json'
        ),
      ],
      ['assets/minecraft/shaders/core/rendertype_solid.fsh', makeStored('assets/minecraft/shaders/core/rendertype_solid.fsh', 'void main(){}', 'text/plain')],
    ]);

    const project: ProjectConfig = {
      id: 'proj_old',
      name: 'Legacy Pack',
      description: 'Old',
      versionName: '1.12.2',
      packFormat: 3,
      targetResolution: 16,
      enabledCategories: ['blocks', 'items', 'entities', 'gui', 'models', 'lang'],
      baseMode: 'existing-copy',
      jarId: null,
      statuses: {},
      customPaths: [],
      createdAt: 1,
      updatedAt: 1,
    };

    const plan = analyzePackUpgrade(project, edits, {
      versionLabel: '1.21.4',
      packFormat: 46,
    });

    expect(plan.ruleCounts.mcmeta).toBe(1);
    expect(plan.ruleCounts['legacy-1-13']).toBe(2);
    expect(plan.ruleCounts['gui-sprites-1-20-2']).toBe(2);
    expect(plan.ruleCounts['armor-elytra-1-21-2']).toBe(3);
    expect(plan.ruleCounts['item-overrides-1-21-4']).toBe(1);
    expect(plan.manualReviewIssues).toHaveLength(1);
    expect(plan.manualReviewIssues[0].code).toBe('migration-warning');
    expect(plan.manualReviewIssues[0].path).toBe('assets/minecraft/shaders/core/rendertype_solid.fsh');

    const res = await executePackUpgrade(
      plan,
      new Set(['mcmeta', 'legacy-1-13', 'gui-sprites-1-20-2', 'armor-elytra-1-21-2', 'item-overrides-1-21-4']),
      edits,
      project
    );

    const outPaths = new Set(res.updates.map((u) => u.path));
    // Verify mcmeta
    expect(outPaths.has('pack.mcmeta')).toBe(true);
    const meta = JSON.parse(res.updates.find((u) => u.path === 'pack.mcmeta')!.data as string);
    expect(meta.pack.pack_format).toBe(46);
    expect(meta.pack.supported_formats).toEqual({ min_inclusive: 46, max_inclusive: 46 });

    // Verify 1.13 renames
    expect(outPaths.has('assets/minecraft/textures/block/oak_planks.png')).toBe(true);
    expect(outPaths.has('assets/minecraft/textures/item/diamond_sword.png')).toBe(true);

    // Verify 1.20.2+ GUI sprite splitting + 9-slice mcmeta
    expect(outPaths.has('assets/minecraft/textures/gui/sprites/hud/hotbar.png')).toBe(true);
    expect(outPaths.has('assets/minecraft/textures/gui/sprites/widget/button.png')).toBe(true);
    expect(outPaths.has('assets/minecraft/textures/gui/sprites/widget/button.png.mcmeta')).toBe(true);
    const btnMeta = JSON.parse(
      res.updates.find((u) => u.path === 'assets/minecraft/textures/gui/sprites/widget/button.png.mcmeta')!.data as string
    );
    expect(btnMeta.gui.scaling.type).toBe('nine_slice');

    // Verify 1.21.2+ armor & elytra moves
    expect(outPaths.has('assets/minecraft/textures/entity/equipment/humanoid/diamond.png')).toBe(true);
    expect(outPaths.has('assets/minecraft/textures/entity/equipment/humanoid_leggings/diamond.png')).toBe(true);
    expect(outPaths.has('assets/minecraft/textures/entity/equipment/wings/elytra.png')).toBe(true);

    // Verify 1.21.4+ item overrides conversion & cleanup
    expect(outPaths.has('assets/minecraft/items/diamond_sword.json')).toBe(true);
    const itemDef = JSON.parse(
      res.updates.find((u) => u.path === 'assets/minecraft/items/diamond_sword.json')!.data as string
    );
    expect(itemDef.model.type).toBe('minecraft:range_dispatch');
    const cleanedModel = JSON.parse(
      res.updates.find((u) => u.path === 'assets/minecraft/models/item/diamond_sword.json')!.data as string
    );
    expect(cleanedModel.overrides).toBeUndefined();

    // Verify shader was NEVER deleted
    expect(res.deletions).not.toContain('assets/minecraft/shaders/core/rendertype_solid.fsh');
  });
});
