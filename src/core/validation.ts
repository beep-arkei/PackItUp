import type { AssetEntry, ValidationIssue } from './types';
import { validateItemDefinitionJson } from './itemDefinitions';
import { validateFontJson } from './fontStudio';
import { validateEmissiveAssets, validateOptifineProperties } from './moddedExtensions';

export function validateJsonText(path: string, rawJson: string): ValidationIssue | null {
  try {
    JSON.parse(rawJson);
    return null;
  } catch (err) {
    return {
      id: `json:${path}`,
      path,
      severity: 'error',
      code: 'invalid-json',
      message: err instanceof Error ? `Invalid JSON: ${err.message}` : 'Malformed JSON syntax',
    };
  }
}

export function validateMcmetaContent(
  mcmetaPath: string,
  rawJson: string,
  imageWidth?: number,
  imageHeight?: number
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  let parsed: { animation?: { frametime?: number; frames?: unknown[] } };
  try {
    parsed = JSON.parse(rawJson);
  } catch (err) {
    issues.push({
      id: `mcmeta-json:${mcmetaPath}`,
      path: mcmetaPath,
      severity: 'error',
      code: 'invalid-json',
      message: err instanceof Error ? `Invalid .mcmeta JSON: ${err.message}` : 'Malformed .mcmeta JSON',
    });
    return issues;
  }

  if (parsed.animation) {
    if (
      parsed.animation.frametime !== undefined &&
      (typeof parsed.animation.frametime !== 'number' || parsed.animation.frametime < 1)
    ) {
      issues.push({
        id: `mcmeta-ft:${mcmetaPath}`,
        path: mcmetaPath,
        severity: 'error',
        code: 'invalid-mcmeta',
        message: 'animation.frametime must be a positive integer (>= 1 tick).',
      });
    }

    if (imageWidth && imageHeight) {
      if (imageHeight % imageWidth !== 0) {
        issues.push({
          id: `mcmeta-dim:${mcmetaPath}`,
          path: mcmetaPath,
          severity: 'error',
          code: 'invalid-mcmeta',
          message: `Frame height (${imageHeight}px) is not an exact multiple of width (${imageWidth}px).`,
        });
      } else if (Array.isArray(parsed.animation.frames)) {
        const frameCount = Math.floor(imageHeight / imageWidth);
        for (const frame of parsed.animation.frames) {
          const idx =
            typeof frame === 'number'
              ? frame
              : frame && typeof frame === 'object' && 'index' in frame
                ? Number((frame as { index: unknown }).index)
                : -1;
          if (!Number.isInteger(idx) || idx < 0 || idx >= frameCount) {
            issues.push({
              id: `mcmeta-frame:${mcmetaPath}`,
              path: mcmetaPath,
              severity: 'warning',
              code: 'invalid-mcmeta',
              message: `Frame index ${idx} out of range (valid: 0–${frameCount - 1}).`,
            });
            break;
          }
        }
      }
    }
  }

  return issues;
}

export function validateAssets(
  assets: AssetEntry[],
  targetResolution: number,
  textContents?: Map<string, string>,
  resolutionOverrides?: Record<string, number>
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const byPath = new Map<string, AssetEntry>();
  const knownModelPaths = new Set<string>();
  const knownAssetPaths = new Set<string>();
  for (const a of assets) {
    byPath.set(a.path, a);
    const lower = a.path.replace(/\\/g, '/').toLowerCase();
    knownAssetPaths.add(lower);
    if (lower.includes('/models/') && lower.endsWith('.json')) {
      knownModelPaths.add(lower);
    }
  }

  for (const asset of assets) {
    // 1. Texture resolution check (only square block/item textures, supporting vertical animated strips)
    const effectiveRes = resolutionOverrides?.[asset.path] ?? targetResolution;
    if (
      asset.tags.checkResolution &&
      asset.width &&
      asset.height
    ) {
      const isVerticalStrip = asset.height > asset.width && asset.height % asset.width === 0;
      const matchesTarget =
        asset.width === effectiveRes &&
        (asset.height === effectiveRes || isVerticalStrip);

      if (!matchesTarget) {
        const label =
          resolutionOverrides?.[asset.path] !== undefined
            ? `override target ${effectiveRes}x${effectiveRes}`
            : `project target ${effectiveRes}x${effectiveRes}`;
        issues.push({
          id: `res:${asset.path}`,
          path: asset.path,
          severity: 'warning',
          code: 'resolution-mismatch',
          message: `Resolution ${asset.width}x${asset.height} differs from ${label}.`,
        });
      }
    }

    // 2. Check .png.mcmeta files
    if (asset.path.toLowerCase().endsWith('.png.mcmeta') && textContents) {
      const raw = textContents.get(asset.path);
      if (raw !== undefined) {
        const imgPath = asset.path.slice(0, -'.mcmeta'.length);
        const img = byPath.get(imgPath);
        issues.push(...validateMcmetaContent(asset.path, raw, img?.width, img?.height));
      }
    }

    // 3. Validate JSON files if content is available in memory (edited/loaded)
    if (
      asset.path.toLowerCase().endsWith('.json') &&
      textContents &&
      textContents.has(asset.path)
    ) {
      const rawJson = textContents.get(asset.path)!;
      const issue = validateJsonText(asset.path, rawJson);
      if (issue) {
        issues.push(issue);
      } else {
        const lowerJsonPath = asset.path.replace(/\\/g, '/').toLowerCase();
        if (lowerJsonPath.includes('/items/')) {
          issues.push(...validateItemDefinitionJson(asset.path, rawJson, knownModelPaths));
        } else if (lowerJsonPath.includes('/font/')) {
          issues.push(...validateFontJson(asset.path, rawJson, knownAssetPaths));
        }
      }
    }
    // 4. Validate OptiFine / Continuity / ETF .properties files
    if (
      asset.path.toLowerCase().endsWith('.properties') &&
      textContents &&
      textContents.has(asset.path)
    ) {
      issues.push(...validateOptifineProperties(asset.path, textContents.get(asset.path)!, knownAssetPaths));
    }
  }

  // 5. Check emissive.properties presence when *_e.png textures exist
  issues.push(...validateEmissiveAssets(assets, knownAssetPaths));

  return issues;
}
