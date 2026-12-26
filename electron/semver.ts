export interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prerelease: string | null;
}

const SEMVER_RE = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;

/**
 * Parses a strict SemVer tag (e.g. `1.2.3`, `v1.2.3`, `v1.2.3-beta.1`).
 * Returns `null` for non-SemVer tags such as `latest` or `nightly`.
 */
export function parseSemver(raw: string | null | undefined): ParsedSemver | null {
  if (!raw || typeof raw !== 'string') return null;
  const match = raw.trim().match(SEMVER_RE);
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] ?? null,
  };
}

/**
 * Extracts a SemVer version string from an asset filename such as
 * `PackItUp-Portable-1.0.1.exe` -> `"1.0.1"`.
 */
export function extractVersionFromAssetName(name: string | null | undefined): string | null {
  if (!name || typeof name !== 'string') return null;
  const cleaned = name.replace(/\.(exe|msi|zip|blockmap|dmg|AppImage|deb|rpm)$/i, '');
  const match = cleaned.match(/(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)/);
  return match ? match[1] : null;
}

/**
 * Returns `true` strictly when `candidate` is a valid SemVer version greater than `current`.
 */
export function isNewerVersion(candidate: string, current: string): boolean {
  const c = parseSemver(candidate);
  const cur = parseSemver(current);
  if (!c || !cur) return false;

  if (c.major !== cur.major) return c.major > cur.major;
  if (c.minor !== cur.minor) return c.minor > cur.minor;
  if (c.patch !== cur.patch) return c.patch > cur.patch;

  // Release (no prerelease) is newer than prerelease of the same X.Y.Z
  if (c.prerelease === cur.prerelease) return false;
  if (!c.prerelease && cur.prerelease) return true;
  if (c.prerelease && !cur.prerelease) return false;
  return (c.prerelease ?? '').localeCompare(cur.prerelease ?? '', undefined, { numeric: true }) > 0;
}

/**
 * Dynamically extracts GitHub `{ owner, repo }` from `package.json`'s `build.publish`
 * or `repository` field without hardcoding repository names.
 */
export function resolveGitHubRepo(
  pkg: Record<string, unknown> | null | undefined
): { owner: string; repo: string } | null {
  if (!pkg || typeof pkg !== 'object') return null;

  // 1. Prefer build.publish GitHub configuration
  const build = pkg.build as Record<string, unknown> | undefined;
  const publish = build?.publish;
  const pubList = Array.isArray(publish) ? publish : publish ? [publish] : [];
  for (const item of pubList) {
    if (
      item &&
      typeof item === 'object' &&
      (item as Record<string, unknown>).provider === 'github'
    ) {
      const owner = String((item as Record<string, unknown>).owner ?? '').trim();
      const repo = String((item as Record<string, unknown>).repo ?? '').trim();
      if (owner && repo) return { owner, repo };
    }
  }

  // 2. Fallback to repository field
  const repoField = pkg.repository;
  const rawUrl =
    typeof repoField === 'string'
      ? repoField
      : repoField && typeof repoField === 'object'
        ? String((repoField as Record<string, unknown>).url ?? '')
        : '';

  const match = rawUrl.match(/github\.com[:/]([^/\s]+)\/([^/\s#?]+?)(?:\.git)?$/i);
  if (match && match[1] && match[2]) {
    return { owner: match[1], repo: match[2] };
  }

  return null;
}
