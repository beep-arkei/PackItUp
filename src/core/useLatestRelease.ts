import { useEffect, useState } from 'react';

export const GITHUB_OWNER = 'beep-arkei';
export const GITHUB_REPO = 'PackItUp';
export const GITHUB_REPO_URL = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}`;
export const GITHUB_RELEASES_URL = `${GITHUB_REPO_URL}/releases`;
const RELEASES_API_URL = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`;

export interface ReleaseAsset {
  name: string;
  size: number;
  browser_download_url: string;
}

export interface ReleaseMetadata {
  tag_name: string;
  html_url: string;
  assets: ReleaseAsset[];
}

export function formatFileMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// Module-level cache so Hero CTA and download modal share a single fetch
let cachedRelease: ReleaseMetadata | null = null;
let cachedError: string | null = null;
let fetchPromise: Promise<void> | null = null;

export function useLatestRelease(enabled: boolean) {
  const [loading, setLoading] = useState(enabled && !cachedRelease && !cachedError);
  const [release, setRelease] = useState<ReleaseMetadata | null>(cachedRelease);
  const [error, setError] = useState<string | null>(cachedError);

  useEffect(() => {
    if (!enabled) return;
    if (cachedRelease || cachedError) {
      setRelease(cachedRelease);
      setError(cachedError);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    if (!fetchPromise) {
      fetchPromise = fetch(RELEASES_API_URL, {
        headers: { Accept: 'application/vnd.github+json' },
      })
        .then(async (res) => {
          if (!res.ok) {
            throw new Error(
              res.status === 404
                ? 'No published release yet.'
                : res.status === 403
                  ? 'GitHub API rate limit reached.'
                  : `HTTP ${res.status}`
            );
          }
          cachedRelease = (await res.json()) as ReleaseMetadata;
          cachedError = null;
        })
        .catch((err) => {
          cachedError =
            err instanceof Error ? err.message : 'Unable to fetch release metadata.';
        });
    }

    void fetchPromise.then(() => {
      if (cancelled) return;
      setRelease(cachedRelease);
      setError(cachedError);
      setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [enabled]);

  const setupAsset =
    release?.assets.find(
      (a) => a.name.toLowerCase().includes('setup') && a.name.toLowerCase().endsWith('.exe')
    ) ?? null;

  const portableAsset =
    release?.assets.find(
      (a) => a.name.toLowerCase().includes('portable') && a.name.toLowerCase().endsWith('.exe')
    ) ?? null;

  return {
    loading,
    release,
    setupAsset,
    portableAsset,
    error,
    releasesPageUrl: release?.html_url ?? GITHUB_RELEASES_URL,
  };
}
