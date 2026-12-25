import type { ProjectConfig } from './types';

export interface ParsedVersionInfo {
  versionName: string;
  packFormat: number;
  minFormat?: [number, number] | number;
  maxFormat?: [number, number] | number;
}

export interface KnownVersionRange {
  label: string;
  minVersion: string;
  packFormat: number;
  isRangeFormat?: boolean;
}

export const KNOWN_PACK_FORMATS: KnownVersionRange[] = [
  { label: '1.21.9 – 1.21.11+', minVersion: '1.21.9', packFormat: 69, isRangeFormat: true },
  { label: '1.21.7 – 1.21.8', minVersion: '1.21.7', packFormat: 64 },
  { label: '1.21.6', minVersion: '1.21.6', packFormat: 63 },
  { label: '1.21.5', minVersion: '1.21.5', packFormat: 55 },
  { label: '1.21.4', minVersion: '1.21.4', packFormat: 46 },
  { label: '1.21.2 – 1.21.3', minVersion: '1.21.2', packFormat: 42 },
  { label: '1.21 – 1.21.1', minVersion: '1.21', packFormat: 34 },
  { label: '1.20.5 – 1.20.6', minVersion: '1.20.5', packFormat: 32 },
  { label: '1.20.3 – 1.20.4', minVersion: '1.20.3', packFormat: 22 },
  { label: '1.20.2', minVersion: '1.20.2', packFormat: 18 },
  { label: '1.20 – 1.20.1', minVersion: '1.20', packFormat: 15 },
  { label: '1.19.4', minVersion: '1.19.4', packFormat: 13 },
  { label: '1.19.3', minVersion: '1.19.3', packFormat: 12 },
  { label: '1.19 – 1.19.2', minVersion: '1.19', packFormat: 9 },
  { label: '1.18 – 1.18.2', minVersion: '1.18', packFormat: 8 },
  { label: '1.17 – 1.17.1', minVersion: '1.17', packFormat: 7 },
  { label: '1.16.2 – 1.16.5', minVersion: '1.16.2', packFormat: 6 },
  { label: '1.15 – 1.16.1', minVersion: '1.15', packFormat: 5 },
  { label: '1.13 – 1.14.4', minVersion: '1.13', packFormat: 4 },
  { label: '1.11 – 1.12.2', minVersion: '1.11', packFormat: 3 },
  { label: '1.9 – 1.10.2', minVersion: '1.9', packFormat: 2 },
  { label: '1.6.1 – 1.8.9', minVersion: '1.6.1', packFormat: 1 },
];

export function compareSemver(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const na = pa[i] ?? 0;
    const nb = pb[i] ?? 0;
    if (na !== nb) return na - nb;
  }
  return 0;
}

export function inferFormatFromVersion(versionString: string): number {
  const match = versionString.match(/(\d+\.\d+(?:\.\d+)?)/);
  if (!match) return 46;
  const ver = match[1];
  for (const entry of KNOWN_PACK_FORMATS) {
    if (compareSemver(ver, entry.minVersion) >= 0) {
      return entry.packFormat;
    }
  }
  return 1;
}

export function parseVersionJson(rawJson: string, fallbackName = 'unknown'): ParsedVersionInfo {
  try {
    const data = JSON.parse(rawJson) as Record<string, unknown>;
    const versionName =
      typeof data.id === 'string'
        ? data.id
        : typeof data.name === 'string'
          ? data.name
          : fallbackName;

    const pv = data.pack_version;
    if (typeof pv === 'number') {
      return { versionName, packFormat: pv };
    }
    if (pv && typeof pv === 'object') {
      const obj = pv as Record<string, unknown>;
      if (typeof obj.resource_major === 'number') {
        const major = obj.resource_major;
        const minor = typeof obj.resource_minor === 'number' ? obj.resource_minor : 0;
        const tuple: [number, number] = [major, minor];
        return {
          versionName,
          packFormat: major,
          minFormat: tuple,
          maxFormat: tuple,
        };
      }
      if (typeof obj.resource === 'number') {
        return { versionName, packFormat: obj.resource };
      }
    }
    return {
      versionName,
      packFormat: inferFormatFromVersion(versionName),
    };
  } catch {
    const clean = fallbackName.replace(/\.jar$/i, '');
    return {
      versionName: clean,
      packFormat: inferFormatFromVersion(clean),
    };
  }
}

export function buildPackMcmeta(
  config: Pick<ProjectConfig, 'description' | 'packFormat' | 'minFormat' | 'maxFormat'>
): string {
  const pack: Record<string, unknown> = {};

  if (config.minFormat !== undefined && config.maxFormat !== undefined) {
    pack.min_format = config.minFormat;
    pack.max_format = config.maxFormat;
    pack.pack_format = config.packFormat;
  } else if (config.packFormat >= 65) {
    pack.min_format = [config.packFormat, 0];
    pack.max_format = [config.packFormat, 0];
    pack.pack_format = config.packFormat;
  } else {
    pack.pack_format = config.packFormat;
  }

  pack.description = config.description || 'Resource pack created with PackItUp';

  return JSON.stringify({ pack }, null, 2);
}

export function parsePackMcmeta(rawJson: string): {
  description: string;
  packFormat: number;
  minFormat?: [number, number] | number;
  maxFormat?: [number, number] | number;
} | null {
  try {
    const data = JSON.parse(rawJson) as { pack?: Record<string, unknown> };
    if (!data || typeof data !== 'object' || !data.pack) return null;
    const pack = data.pack;
    const desc =
      typeof pack.description === 'string'
        ? pack.description
        : pack.description
          ? JSON.stringify(pack.description)
          : '';
    const minF = pack.min_format as [number, number] | number | undefined;
    const maxF = pack.max_format as [number, number] | number | undefined;
    const fmt =
      typeof pack.pack_format === 'number'
        ? pack.pack_format
        : Array.isArray(minF)
          ? minF[0]
          : typeof minF === 'number'
            ? minF
            : 46;

    return {
      description: desc,
      packFormat: fmt,
      minFormat: minF,
      maxFormat: maxF,
    };
  } catch {
    return null;
  }
}
