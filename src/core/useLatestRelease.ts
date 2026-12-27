import { useCallback, useEffect, useState } from 'react';
import { extractVersionFromAssetName, parseSemver } from '../../electron/semver';

export const GITHUB_OWNER = 'beep-arkei';
export const GITHUB_REPO = 'PackItUp';
export const GITHUB_REPO_URL = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}`;
export const GITHUB_RELEASES_URL = `${GITHUB_REPO_URL}/releases`;
const RELEASES_LATEST_API_URL = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`;
const RELEASES_LIST_API_URL = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases?per_page=10`;
const CACHE_TTL_MS = 60_000;

export interface ReleaseAsset {
  name: string;
  size: number;
  browser_download_url: string;
}

export interface ReleaseMetadata {
  tag_name: string;
  html_url: string;
  draft?: boolean;
  prerelease?: boolean;
  assets: ReleaseAsset[];
}

export function formatFileMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function findWindowsAssets(assets: ReleaseAsset[]): {
  setupAsset: ReleaseAsset | null;
  portableAsset: ReleaseAsset | null;
} {
  const setupAsset =
    assets.find(
      (a) => a.name.toLowerCase().includes('setup') && a.name.toLowerCase().endsWith('.exe')
    ) ?? null;

  const portableAsset =
    assets.find(
      (a) => a.name.toLowerCase().includes('portable') && a.name.toLowerCase().endsWith('.exe')
    ) ?? null;

  return { setupAsset, portableAsset };
}

export function pickBestWindowsRelease(releases: ReleaseMetadata[]): ReleaseMetadata | null {
  const nonDrafts = releases.filter((r) => !r.draft);
  if (nonDrafts.length === 0) return null;

  const withExe = nonDrafts.find((r) => {
    const { setupAsset, portableAsset } = findWindowsAssets(r.assets ?? []);
    return Boolean(setupAsset || portableAsset);
  });

  return withExe ?? nonDrafts[0];
}

export function resolveReleaseDisplayVersion(
  release: ReleaseMetadata | null,
  setupAsset: ReleaseAsset | null,
  portableAsset: ReleaseAsset | null
): string {
  if (!release) return '';
  if (parseSemver(release.tag_name)) {
    return `v${release.tag_name.replace(/^v/i, '')}`;
  }
  const extracted =
    extractVersionFromAssetName(setupAsset?.name) ??
    extractVersionFromAssetName(portableAsset?.name);
  if (extracted) {
    return `v${extracted}`;
  }
  return release.tag_name;
}

// Short-TTL module cache — ONLY caches valid releases that actually contain Windows .exe assets
let cachedRelease: ReleaseMetadata | null = null;
let cachedAtMs = 0;
let inFlightPromise: Promise<{ release: ReleaseMetadata | null; error: string | null }> | null =
  null;

function isCacheFresh(): boolean {
  if (!cachedRelease) return false;
  const { setupAsset, portableAsset } = findWindowsAssets(cachedRelease.assets ?? []);
  if (!setupAsset && !portableAsset) return false;
  return Date.now() - cachedAtMs < CACHE_TTL_MS;
}

async function fetchBestRelease(): Promise<{
  release: ReleaseMetadata | null;
  error: string | null;
}> {
  let latestCandidate: ReleaseMetadata | null = null;
  let lastError: string | null = null;

  // 1. Try /releases/latest (cache-busted so CI upload transitions resolve immediately)
  try {
    const res = await fetch(RELEASES_LATEST_API_URL, {
      cache: 'no-store',
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (res.ok) {
      const data = (await res.json()) as ReleaseMetadata;
      const { setupAsset, portableAsset } = findWindowsAssets(data.assets ?? []);
      if (setupAsset || portableAsset) {
        return { release: data, error: null };
      }
      latestCandidate = data;
    } else if (res.status === 403) {
      lastError = 'GitHub API rate limit reached.';
    } else if (res.status === 404) {
      lastError = 'No published release yet.';
    } else {
      lastError = `HTTP ${res.status}`;
    }
  } catch (err) {
    lastError = err instanceof Error ? err.message : 'Unable to fetch release metadata.';
  }

  // 2. Fallback to /releases?per_page=10 (survives empty latest assets during uploads)
  try {
    const res = await fetch(RELEASES_LIST_API_URL, {
      cache: 'no-store',
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (res.ok) {
      const list = (await res.json()) as ReleaseMetadata[];
      if (Array.isArray(list)) {
        const best = pickBestWindowsRelease(list);
        if (best) {
          const { setupAsset, portableAsset } = findWindowsAssets(best.assets ?? []);
          if (setupAsset || portableAsset) {
            return { release: best, error: null };
          }
          if (!latestCandidate) latestCandidate = best;
        }
      }
    } else if (!lastError) {
      lastError =
        res.status === 403 ? 'GitHub API rate limit reached.' : `HTTP ${res.status}`;
    }
  } catch (err) {
    if (!lastError) {
      lastError = err instanceof Error ? err.message : 'Unable to fetch release metadata.';
    }
  }

  if (latestCandidate) {
    return { release: latestCandidate, error: null };
  }
  return { release: null, error: lastError ?? 'Unable to fetch release metadata.' };
}

export function useLatestRelease(enabled: boolean) {
  const fresh = isCacheFresh();
  const [loading, setLoading] = useState(enabled && !fresh);
  const [release, setRelease] = useState<ReleaseMetadata | null>(fresh ? cachedRelease : null);
  const [error, setError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const refresh = useCallback(() => {
    cachedRelease = null;
    cachedAtMs = 0;
    inFlightPromise = null;
    setError(null);
    setLoading(true);
    setRefreshTick((t) => t + 1);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    if (refreshTick === 0 && isCacheFresh()) {
      setRelease(cachedRelease);
      setError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    if (!inFlightPromise) {
      inFlightPromise = fetchBestRelease().finally(() => {
        inFlightPromise = null;
      });
    }

    void inFlightPromise.then((result) => {
      if (result.release) {
        const { setupAsset, portableAsset } = findWindowsAssets(result.release.assets ?? []);
        if (setupAsset || portableAsset) {
          cachedRelease = result.release;
          cachedAtMs = Date.now();
        }
      }
      if (cancelled) return;
      setRelease(result.release);
      setError(result.error);
      setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [enabled, refreshTick]);

  const { setupAsset, portableAsset } = findWindowsAssets(release?.assets ?? []);
  const displayVersion = resolveReleaseDisplayVersion(release, setupAsset, portableAsset);

  return {
    loading,
    release,
    displayVersion,
    setupAsset,
    portableAsset,
    error,
    releasesPageUrl: release?.html_url ?? GITHUB_RELEASES_URL,
    refresh,
  };
}
