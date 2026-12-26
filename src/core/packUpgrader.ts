import type { AssetStatus, ProjectConfig, StoredBinary, ValidationIssue } from './types';
import { buildPackMcmeta } from './minecraftVersions';
import {
  LEGACY_ATLAS_PATHS,
  LEGACY_ATLAS_SLICES,
  buildNineSliceMcmeta,
  scaleAtlasRect,
  sliceRgbaRegion,
} from './hudGui';
import { decodePngRgba, encodePngRgba } from './pngCodec';
import {
  convertLegacyOverridesToItemDef,
  type LegacyModelOverride,
} from './itemDefinitions';

export type UpgradeRuleId =
  | 'mcmeta'
  | 'legacy-1-13'
  | 'gui-sprites-1-20-2'
  | 'armor-elytra-1-21-2'
  | 'item-overrides-1-21-4';

export interface UpgradeTarget {
  versionLabel: string;
  packFormat: number;
  minFormat?: [number, number] | number;
  maxFormat?: [number, number] | number;
}

export interface UpgradeAction {
  ruleId: UpgradeRuleId;
  kind: 'update' | 'rename' | 'split' | 'convert';
  sourcePath: string;
  targetPaths: string[];
  description: string;
}

export interface UpgradePlan {
  sourceFormat: number;
  target: UpgradeTarget;
  actions: UpgradeAction[];
  ruleCounts: Record<UpgradeRuleId, number>;
  manualReviewIssues: ValidationIssue[];
}

export interface UpgradeExecutionResult {
  updates: { path: string; data: ArrayBuffer | string; mimeType?: string; markStatus?: AssetStatus }[];
  deletions: string[];
  projectPatch: Partial<ProjectConfig>;
  manualReviewIssues: ValidationIssue[];
  summary: string;
}

export const UPGRADE_RULE_META: {
  id: UpgradeRuleId;
  title: string;
  minFormat: number;
  description: string;
}[] = [
  {
    id: 'mcmeta',
    title: 'pack.mcmeta Format Metadata',
    minFormat: 1,
    description: 'Updates pack_format and writes supported_formats or min_format/max_format.',
  },
  {
    id: 'legacy-1-13',
    title: '1.13 Path & Flattening Renames',
    minFormat: 4,
    description: 'Moves textures/blocks & textures/items to singular paths and renames legacy IDs.',
  },
  {
    id: 'gui-sprites-1-20-2',
    title: '1.20.2+ GUI Sprite Splitter',
    minFormat: 18,
    description: 'Slices widgets.png, icons.png, and bars.png into individual sprites + 9-slice .mcmeta.',
  },
  {
    id: 'armor-elytra-1-21-2',
    title: '1.21.2+ Armor & Elytra Paths',
    minFormat: 42,
    description: 'Moves legacy models/armor/* and elytra.png into entity/equipment/ subfolders.',
  },
  {
    id: 'item-overrides-1-21-4',
    title: '1.21.4+ Item Overrides Converter',
    minFormat: 46,
    description: 'Converts models/item/*.json overrides arrays into assets/minecraft/items/*.json.',
  },
];

const LEGACY_1_13_BLOCK_RENAMES: Record<string, string> = {
  planks_oak: 'oak_planks',
  planks_spruce: 'spruce_planks',
  planks_birch: 'birch_planks',
  planks_jungle: 'jungle_planks',
  planks_acacia: 'acacia_planks',
  planks_big_oak: 'dark_oak_planks',
  log_oak: 'oak_log',
  log_oak_top: 'oak_log_top',
  log_spruce: 'spruce_log',
  log_spruce_top: 'spruce_log_top',
  log_birch: 'birch_log',
  log_birch_top: 'birch_log_top',
  log_jungle: 'jungle_log',
  log_jungle_top: 'jungle_log_top',
  log_acacia: 'acacia_log',
  log_acacia_top: 'acacia_log_top',
  log_big_oak: 'dark_oak_log',
  log_big_oak_top: 'dark_oak_log_top',
  cobblestone_mossy: 'mossy_cobblestone',
  stonebrick: 'stone_bricks',
  stonebrick_mossy: 'mossy_stone_bricks',
  stonebrick_cracked: 'cracked_stone_bricks',
  stonebrick_carved: 'chiseled_stone_bricks',
  grass_side: 'grass_block_side',
  grass_top: 'grass_block_top',
  grass_side_overlay: 'grass_block_side_overlay',
  grass_side_snowed: 'grass_block_snow',
  hardened_clay: 'terracotta',
  reeds: 'sugar_cane',
  tallgrass: 'short_grass',
};

const LEGACY_1_13_ITEM_RENAMES: Record<string, string> = {
  apple_golden: 'golden_apple',
  beef_raw: 'beef',
  beef_cooked: 'cooked_beef',
  chicken_raw: 'chicken',
  chicken_cooked: 'cooked_chicken',
  porkchop_raw: 'porkchop',
  porkchop_cooked: 'cooked_porkchop',
  mutton_raw: 'mutton',
  mutton_cooked: 'cooked_mutton',
  rabbit_raw: 'rabbit',
  rabbit_cooked: 'cooked_rabbit',
  bucket_empty: 'bucket',
  bucket_water: 'water_bucket',
  bucket_lava: 'lava_bucket',
  bucket_milk: 'milk_bucket',
  dye_powder_black: 'ink_sac',
  dye_powder_red: 'red_dye',
  dye_powder_green: 'green_dye',
  dye_powder_blue: 'lapis_lazuli',
  dye_powder_yellow: 'yellow_dye',
  dye_powder_white: 'bone_meal',
  reeds: 'sugar_cane',
  door_wood: 'oak_door',
  door_iron: 'iron_door',
  gold_sword: 'golden_sword',
  gold_pickaxe: 'golden_pickaxe',
  gold_axe: 'golden_axe',
  gold_shovel: 'golden_shovel',
  gold_hoe: 'golden_hoe',
};

const TOOL_MATERIAL_PREFIXES = ['wood', 'stone', 'iron', 'gold', 'diamond'];
const TOOL_KINDS = ['sword', 'pickaxe', 'axe', 'shovel', 'hoe'];

function renameLegacy113Path(rawPath: string): string | null {
  const norm = rawPath.replace(/\\/g, '/');
  const lower = norm.toLowerCase();

  let targetDir: string | null = null;
  let rel = '';
  let isBlock = false;
  let isItem = false;

  if (lower.startsWith('assets/minecraft/textures/blocks/')) {
    targetDir = 'assets/minecraft/textures/block/';
    rel = norm.slice('assets/minecraft/textures/blocks/'.length);
    isBlock = true;
  } else if (lower.startsWith('assets/minecraft/textures/items/')) {
    targetDir = 'assets/minecraft/textures/item/';
    rel = norm.slice('assets/minecraft/textures/items/'.length);
    isItem = true;
  } else if (lower.startsWith('assets/minecraft/textures/block/')) {
    targetDir = 'assets/minecraft/textures/block/';
    rel = norm.slice('assets/minecraft/textures/block/'.length);
    isBlock = true;
  } else if (lower.startsWith('assets/minecraft/textures/item/')) {
    targetDir = 'assets/minecraft/textures/item/';
    rel = norm.slice('assets/minecraft/textures/item/'.length);
    isItem = true;
  } else {
    return null;
  }

  const extMatch = rel.match(/(\.png(?:\.mcmeta)?)$/i);
  if (!extMatch) return isBlock || isItem ? `${targetDir}${rel}` : null;
  const ext = extMatch[1];
  const stem = rel.slice(0, -ext.length);
  const stemLower = stem.toLowerCase();
  let newStem = stem;

  if (isBlock) {
    if (LEGACY_1_13_BLOCK_RENAMES[stemLower]) {
      newStem = LEGACY_1_13_BLOCK_RENAMES[stemLower];
    } else if (stemLower.startsWith('wool_colored_')) {
      const c = stemLower.slice('wool_colored_'.length).replace('silver', 'light_gray');
      newStem = `${c}_wool`;
    } else if (stemLower.startsWith('hardened_clay_stained_')) {
      const c = stemLower.slice('hardened_clay_stained_'.length).replace('silver', 'light_gray');
      newStem = `${c}_terracotta`;
    } else if (stemLower.startsWith('glass_') && !stemLower.startsWith('glass_pane_top')) {
      const c = stemLower.slice('glass_'.length).replace('silver', 'light_gray');
      newStem = `${c}_stained_glass`;
    }
  } else if (isItem) {
    if (LEGACY_1_13_ITEM_RENAMES[stemLower]) {
      newStem = LEGACY_1_13_ITEM_RENAMES[stemLower];
    } else {
      for (const mat of TOOL_MATERIAL_PREFIXES) {
        const modernMat = mat === 'wood' ? 'wooden' : mat === 'gold' ? 'golden' : mat;
        for (const kind of TOOL_KINDS) {
          if (stemLower === `${mat}_${kind}` || stemLower === `${kind}_${mat}`) {
            newStem = `${modernMat}_${kind}`;
          }
        }
      }
    }
  }

  const candidate = `${targetDir}${newStem}${ext}`;
  return candidate !== norm ? candidate : null;
}

const MODERN_BUTTON_SLICES = [
  { path: 'assets/minecraft/textures/gui/sprites/widget/button_disabled.png', x: 0, y: 46, w: 200, h: 20 },
  { path: 'assets/minecraft/textures/gui/sprites/widget/button.png', x: 0, y: 66, w: 200, h: 20 },
  { path: 'assets/minecraft/textures/gui/sprites/widget/button_highlighted.png', x: 0, y: 86, w: 200, h: 20 },
];

export function analyzePackUpgrade(
  project: ProjectConfig,
  editsMap: Map<string, StoredBinary>,
  target: UpgradeTarget
): UpgradePlan {
  const actions: UpgradeAction[] = [];
  const manualReviewIssues: ValidationIssue[] = [];
  const ruleCounts: Record<UpgradeRuleId, number> = {
    mcmeta: 0,
    'legacy-1-13': 0,
    'gui-sprites-1-20-2': 0,
    'armor-elytra-1-21-2': 0,
    'item-overrides-1-21-4': 0,
  };

  // 1. Metadata (pack.mcmeta)
  if (project.packFormat !== target.packFormat || !editsMap.has('pack.mcmeta')) {
    actions.push({
      ruleId: 'mcmeta',
      kind: 'update',
      sourcePath: 'pack.mcmeta',
      targetPaths: ['pack.mcmeta'],
      description: `Update pack_format ${project.packFormat} → ${target.packFormat}${target.packFormat >= 65 ? ' (min_format/max_format)' : target.packFormat >= 16 ? ' (supported_formats)' : ''}`,
    });
    ruleCounts.mcmeta++;
  }

  const decoder = new TextDecoder();
  const paths = Array.from(editsMap.keys()).sort((a, b) => a.localeCompare(b));

  for (const path of paths) {
    const norm = path.replace(/\\/g, '/');
    const lower = norm.toLowerCase();

    // 2. Legacy 1.13 path renames
    if (target.packFormat >= 4) {
      const renamed = renameLegacy113Path(norm);
      if (renamed) {
        actions.push({
          ruleId: 'legacy-1-13',
          kind: 'rename',
          sourcePath: norm,
          targetPaths: [renamed],
          description: `${norm.split('/').pop()} → ${renamed}`,
        });
        ruleCounts['legacy-1-13']++;
      }
    }

    // 3. 1.20.2+ GUI Sprite Splitter
    if (
      target.packFormat >= 18 &&
      (lower === LEGACY_ATLAS_PATHS.widgets ||
        lower === LEGACY_ATLAS_PATHS.icons ||
        lower === LEGACY_ATLAS_PATHS.bars)
    ) {
      const atlasKey =
        lower === LEGACY_ATLAS_PATHS.widgets
          ? 'widgets'
          : lower === LEGACY_ATLAS_PATHS.icons
            ? 'icons'
            : 'bars';
      const targetPaths = Object.entries(LEGACY_ATLAS_SLICES)
        .filter(([, r]) => r.atlas === atlasKey)
        .map(([p]) => p);
      if (atlasKey === 'widgets') {
        for (const b of MODERN_BUTTON_SLICES) {
          targetPaths.push(b.path, `${b.path}.mcmeta`);
        }
      }
      if (targetPaths.length > 0) {
        actions.push({
          ruleId: 'gui-sprites-1-20-2',
          kind: 'split',
          sourcePath: norm,
          targetPaths,
          description: `Slice ${atlasKey}.png into ${targetPaths.length} modern sprites/metadata files`,
        });
        ruleCounts['gui-sprites-1-20-2']++;
      }
    }

    // 4. 1.21.2+ Armor & Elytra migration
    if (target.packFormat >= 42) {
      const l1 = lower.match(/^assets\/minecraft\/textures\/models\/armor\/([^/]+)_layer_1\.png$/);
      if (l1) {
        const dest = `assets/minecraft/textures/entity/equipment/humanoid/${l1[1]}.png`;
        actions.push({
          ruleId: 'armor-elytra-1-21-2',
          kind: 'rename',
          sourcePath: norm,
          targetPaths: [dest],
          description: `Move ${l1[1]} armor layer 1 → entity/equipment/humanoid/`,
        });
        ruleCounts['armor-elytra-1-21-2']++;
      }
      const l2 = lower.match(/^assets\/minecraft\/textures\/models\/armor\/([^/]+)_layer_2\.png$/);
      if (l2) {
        const dest = `assets/minecraft/textures/entity/equipment/humanoid_leggings/${l2[1]}.png`;
        actions.push({
          ruleId: 'armor-elytra-1-21-2',
          kind: 'rename',
          sourcePath: norm,
          targetPaths: [dest],
          description: `Move ${l2[1]} leggings layer 2 → entity/equipment/humanoid_leggings/`,
        });
        ruleCounts['armor-elytra-1-21-2']++;
      }
      if (lower === 'assets/minecraft/textures/entity/elytra.png') {
        const dest = 'assets/minecraft/textures/entity/equipment/wings/elytra.png';
        actions.push({
          ruleId: 'armor-elytra-1-21-2',
          kind: 'rename',
          sourcePath: norm,
          targetPaths: [dest],
          description: 'Move elytra.png → entity/equipment/wings/elytra.png',
        });
        ruleCounts['armor-elytra-1-21-2']++;
      }
    }

    // 5. 1.21.4+ Item Overrides Converter
    if (
      target.packFormat >= 46 &&
      lower.startsWith('assets/minecraft/models/item/') &&
      lower.endsWith('.json')
    ) {
      const bin = editsMap.get(path);
      if (bin) {
        try {
          const parsed = JSON.parse(decoder.decode(bin.data)) as {
            overrides?: LegacyModelOverride[];
          };
          if (Array.isArray(parsed.overrides) && parsed.overrides.length > 0) {
            const itemId = norm.split('/').pop()!.replace(/\.json$/i, '');
            const dest = `assets/minecraft/items/${itemId}.json`;
            actions.push({
              ruleId: 'item-overrides-1-21-4',
              kind: 'convert',
              sourcePath: norm,
              targetPaths: [dest, norm],
              description: `Convert ${parsed.overrides.length} override(s) → ${dest}`,
            });
            ruleCounts['item-overrides-1-21-4']++;
          }
        } catch {
          // leave malformed JSON for validation view
        }
      }
    }

    // 6. Manual review / unresolvable flags (never deleted!)
    if (lower.includes('/shaders/core/') || lower.includes('/shaders/program/')) {
      manualReviewIssues.push({
        id: `mig-shader:${norm}`,
        path: norm,
        severity: 'warning',
        code: 'migration-warning',
        message: 'Custom core shader kept untouched — GLSL uniforms/attributes may require manual porting for this Minecraft version.',
      });
    } else if (lower.includes('/optifine/') || lower.includes('/mcpatcher/')) {
      manualReviewIssues.push({
        id: `mig-optifine:${norm}`,
        path: norm,
        severity: 'warning',
        code: 'migration-warning',
        message: 'OptiFine/MCPatcher asset kept untouched — verify compatibility with OptiFine or EMF/ETF/CIT mods.',
      });
    } else if (lower.startsWith('assets/') && !lower.startsWith('assets/minecraft/')) {
      manualReviewIssues.push({
        id: `mig-ns:${norm}`,
        path: norm,
        severity: 'warning',
        code: 'migration-warning',
        message: 'Non-vanilla namespace asset kept untouched — PackItUp only auto-migrates assets/minecraft/.',
      });
    }
  }

  return {
    sourceFormat: project.packFormat,
    target,
    actions,
    ruleCounts,
    manualReviewIssues,
  };
}

export async function executePackUpgrade(
  plan: UpgradePlan,
  enabledRules: Set<UpgradeRuleId>,
  editsMap: Map<string, StoredBinary>,
  project: ProjectConfig
): Promise<UpgradeExecutionResult> {
  const updates: UpgradeExecutionResult['updates'] = [];
  const deletions: string[] = [];
  const decoder = new TextDecoder();
  const projectPatch: Partial<ProjectConfig> = {};

  let mcmetaUpdated = false;
  let renamedCount = 0;
  let spriteCount = 0;
  let convertedCount = 0;

  for (const action of plan.actions) {
    if (!enabledRules.has(action.ruleId)) continue;

    if (action.ruleId === 'mcmeta') {
      const targetFmt = plan.target.packFormat;
      const minFmt = plan.target.minFormat ?? (targetFmt >= 65 ? [targetFmt, 0] : undefined);
      const maxFmt = plan.target.maxFormat ?? (targetFmt >= 65 ? [targetFmt, 0] : undefined);
      let mcmetaJson = buildPackMcmeta({
        description: project.description,
        packFormat: targetFmt,
        minFormat: minFmt,
        maxFormat: maxFmt,
      });

      // Add supported_formats for 1.20–1.21.8 convenience while keeping pack_format valid
      if (targetFmt >= 16 && targetFmt < 65) {
        try {
          const parsed = JSON.parse(mcmetaJson) as { pack: Record<string, unknown> };
          parsed.pack.supported_formats = { min_inclusive: targetFmt, max_inclusive: targetFmt };
          mcmetaJson = JSON.stringify(parsed, null, 2);
        } catch {
          // keep generated mcmeta
        }
      }

      updates.push({
        path: 'pack.mcmeta',
        data: mcmetaJson,
        mimeType: 'application/json',
        markStatus: 'completed',
      });
      projectPatch.packFormat = targetFmt;
      projectPatch.versionName = plan.target.versionLabel;
      projectPatch.minFormat = minFmt;
      projectPatch.maxFormat = maxFmt;
      mcmetaUpdated = true;
      continue;
    }

    if (action.ruleId === 'legacy-1-13' || action.ruleId === 'armor-elytra-1-21-2') {
      const src = editsMap.get(action.sourcePath);
      if (!src) continue;
      const dest = action.targetPaths[0];
      updates.push({
        path: dest,
        data: src.data.slice(0),
        mimeType: src.mimeType,
        markStatus: 'completed',
      });
      deletions.push(action.sourcePath);
      renamedCount++;
      continue;
    }

    if (action.ruleId === 'gui-sprites-1-20-2') {
      const src = editsMap.get(action.sourcePath);
      if (!src) continue;
      const decoded = await decodePngRgba(src.data);
      if (!decoded) continue;

      const lower = action.sourcePath.toLowerCase();
      const atlasKey =
        lower === LEGACY_ATLAS_PATHS.widgets
          ? 'widgets'
          : lower === LEGACY_ATLAS_PATHS.icons
            ? 'icons'
            : 'bars';

      for (const [destPath, rect] of Object.entries(LEGACY_ATLAS_SLICES)) {
        if (rect.atlas !== atlasKey) continue;
        const scaled = scaleAtlasRect(rect, decoded.width);
        const sub = sliceRgbaRegion(decoded, scaled.x, scaled.y, scaled.w, scaled.h);
        const pngBuf = await encodePngRgba(sub.width, sub.height, sub.data);
        updates.push({
          path: destPath,
          data: pngBuf,
          mimeType: 'image/png',
          markStatus: 'completed',
        });
        spriteCount++;
      }

      if (atlasKey === 'widgets') {
        for (const btn of MODERN_BUTTON_SLICES) {
          const scaled = scaleAtlasRect({ atlas: 'widgets', ...btn }, decoded.width);
          const sub = sliceRgbaRegion(decoded, scaled.x, scaled.y, scaled.w, scaled.h);
          const pngBuf = await encodePngRgba(sub.width, sub.height, sub.data);
          updates.push({
            path: btn.path,
            data: pngBuf,
            mimeType: 'image/png',
            markStatus: 'completed',
          });
          updates.push({
            path: `${btn.path}.mcmeta`,
            data: buildNineSliceMcmeta(null, {
              width: 200,
              height: 20,
              border: { left: 3, top: 3, right: 3, bottom: 3 },
            }),
            mimeType: 'application/json',
            markStatus: 'completed',
          });
          spriteCount += 2;
        }
      }
      continue;
    }

    if (action.ruleId === 'item-overrides-1-21-4') {
      const src = editsMap.get(action.sourcePath);
      if (!src) continue;
      try {
        const parsed = JSON.parse(decoder.decode(src.data)) as Record<string, unknown> & {
          overrides?: LegacyModelOverride[];
        };
        if (!Array.isArray(parsed.overrides) || parsed.overrides.length === 0) continue;
        const itemId = action.sourcePath.split('/').pop()!.replace(/\.json$/i, '');
        const itemDefPath = `assets/minecraft/items/${itemId}.json`;
        const converted = convertLegacyOverridesToItemDef(
          parsed.overrides,
          `minecraft:item/${itemId}`
        );
        updates.push({
          path: itemDefPath,
          data: JSON.stringify(converted, null, 2),
          mimeType: 'application/json',
          markStatus: 'completed',
        });
        const cleaned = { ...parsed };
        delete cleaned.overrides;
        updates.push({
          path: action.sourcePath,
          data: JSON.stringify(cleaned, null, 2),
          mimeType: 'application/json',
          markStatus: 'completed',
        });
        convertedCount++;
      } catch {
        // skip invalid model json
      }
    }
  }

  const parts: string[] = [];
  if (mcmetaUpdated) parts.push(`pack.mcmeta → fmt ${plan.target.packFormat}`);
  if (renamedCount > 0) parts.push(`${renamedCount} renamed`);
  if (spriteCount > 0) parts.push(`${spriteCount} GUI sprites/mcmeta generated`);
  if (convertedCount > 0) parts.push(`${convertedCount} item definitions converted`);
  if (plan.manualReviewIssues.length > 0) {
    parts.push(`${plan.manualReviewIssues.length} flagged for manual review`);
  }

  return {
    updates,
    deletions,
    projectPatch,
    manualReviewIssues: plan.manualReviewIssues,
    summary: parts.length > 0 ? parts.join(' · ') : 'No migration changes applied.',
  };
}
