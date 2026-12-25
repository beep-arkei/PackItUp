import React, { useEffect, useState } from 'react';
import { useProject } from '../../state/ProjectContext';
import { ToolButton } from '../ui/ToolButton';
import { PixelIcon } from '../ui/PixelIcon';

const REPO_OWNER = 'beep-arkei';
const REPO_NAME = 'PackItUp';
const RELEASES_API_URL = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/releases/latest`;
const RELEASES_PAGE_URL = `https://github.com/${REPO_OWNER}/${REPO_NAME}/releases`;

interface ReleaseAsset {
  name: string;
  size: number;
  browser_download_url: string;
}

interface ReleaseMetadata {
  tag_name: string;
  html_url: string;
  assets: ReleaseAsset[];
}

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const WindowsDownloadModal: React.FC = () => {
  const { setActiveModal, isDesktop } = useProject();
  const [loading, setLoading] = useState(true);
  const [release, setRelease] = useState<ReleaseMetadata | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isDesktop) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetch(RELEASES_API_URL, { headers: { Accept: 'application/vnd.github+json' } })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(
            res.status === 404
              ? 'No published release found yet.'
              : res.status === 403
                ? 'GitHub API rate limit reached.'
                : `HTTP ${res.status}`
          );
        }
        return (await res.json()) as ReleaseMetadata;
      })
      .then((data) => {
        if (!cancelled) setRelease(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to fetch release metadata.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isDesktop]);

  if (isDesktop) return null;

  const setupAsset = release?.assets.find(
    (a) => a.name.toLowerCase().includes('setup') && a.name.toLowerCase().endsWith('.exe')
  );
  const portableAsset = release?.assets.find(
    (a) => a.name.toLowerCase().includes('portable') && a.name.toLowerCase().endsWith('.exe')
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70">
      <div className="w-[460px] max-w-[95vw] bg-[#18181b] border border-[#2e2e33] rounded-[2px] flex flex-col">
        <div className="h-10 px-4 flex items-center justify-between bg-[var(--bg-app)] border-b border-[var(--border)]">
          <h2 className="text-xs font-semibold text-[var(--text-primary)]">
            Windows App (.exe)
          </h2>
          <ToolButton variant="ghost" size="xs" onClick={() => setActiveModal(null)}>
            <PixelIcon name="close" size={16} />
          </ToolButton>
        </div>

        <div className="p-5 flex flex-col gap-4">
          <ul className="flex flex-col gap-1.5 text-[11px] text-[var(--text-secondary)]">
            <li className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 bg-[var(--accent)] shrink-0" />
              <span>
                Auto-detects <span className="font-mono-tech text-[var(--text-primary)]">%APPDATA%\.minecraft</span>
              </span>
            </li>
            <li className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 bg-[var(--accent)] shrink-0" />
              <span>
                Direct export to <span className="font-mono-tech text-[var(--text-primary)]">resourcepacks/</span>
              </span>
            </li>
          </ul>

          <div className="border border-[var(--border)] bg-[var(--bg-canvas)] p-3 flex flex-col gap-2.5">
            {loading ? (
              <div className="font-mono-tech text-[11px] text-[var(--text-muted)]">
                Fetching latest release...
              </div>
            ) : error || (!setupAsset && !portableAsset) ? (
              <div className="flex flex-col gap-2.5">
                <div className="text-[11px] text-[var(--text-muted)]">
                  {error ?? 'No Windows .exe binaries attached to the latest release yet.'}
                </div>
                <a
                  href={release?.html_url ?? RELEASES_PAGE_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 h-8 px-3 text-xs font-medium bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-strong)] rounded-[2px] text-[var(--text-primary)]"
                >
                  <PixelIcon name="external" size={16} />
                  Open GitHub Releases
                </a>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between border-b border-[var(--border)] pb-2">
                  <span className="text-[11px] text-[var(--text-secondary)]">Latest Release</span>
                  <span className="font-mono-tech text-xs font-medium text-[var(--accent)]">
                    {release?.tag_name}
                  </span>
                </div>

                {setupAsset && (
                  <a
                    href={setupAsset.browser_download_url}
                    className="h-9 px-3 flex items-center justify-between bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-text)] border border-[var(--accent)] rounded-[2px] btn-bevel text-xs font-medium"
                  >
                    <span className="flex items-center gap-1.5">
                      <PixelIcon name="download" size={16} />
                      Installer ({setupAsset.name})
                    </span>
                    <span className="font-mono-tech text-[10px]">
                      {formatMb(setupAsset.size)}
                    </span>
                  </a>
                )}

                {portableAsset && (
                  <a
                    href={portableAsset.browser_download_url}
                    className="h-8 px-3 flex items-center justify-between bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border border-[var(--border-strong)] rounded-[2px] text-xs"
                  >
                    <span className="flex items-center gap-1.5">
                      <PixelIcon name="download" size={16} />
                      Portable ({portableAsset.name})
                    </span>
                    <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
                      {formatMb(portableAsset.size)}
                    </span>
                  </a>
                )}

                <a
                  href={release?.html_url ?? RELEASES_PAGE_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[10px] font-mono-tech text-[var(--text-muted)] hover:text-[var(--text-primary)] self-end"
                >
                  All releases on GitHub
                </a>
              </>
            )}
          </div>
        </div>

        <div className="h-11 px-4 flex items-center justify-end bg-[var(--bg-app)] border-t border-[var(--border)]">
          <ToolButton size="sm" onClick={() => setActiveModal(null)}>
            Close
          </ToolButton>
        </div>
      </div>
    </div>
  );
};
