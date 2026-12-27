import { describe, expect, it } from 'vitest';
import {
  cleanReleaseNotes,
  extractVersionFromAssetName,
  isNewerVersion,
  parseLatestYml,
  parseSemver,
  resolveGitHubRepo,
} from '../../../electron/semver';
import {
  findWindowsAssets,
  pickBestWindowsRelease,
  resolveReleaseDisplayVersion,
  type ReleaseMetadata,
} from '../useLatestRelease';

describe('electron/semver', () => {
  it('parses valid SemVer tags and rejects non-SemVer tags', () => {
    expect(parseSemver('v1.2.3')).toEqual({ major: 1, minor: 2, patch: 3, prerelease: null });
    expect(parseSemver('2.0.0-beta.1')).toEqual({
      major: 2,
      minor: 0,
      patch: 0,
      prerelease: 'beta.1',
    });
    expect(parseSemver('latest')).toBeNull();
    expect(parseSemver('main')).toBeNull();
  });

  it('compares SemVer versions accurately', () => {
    expect(isNewerVersion('v1.0.1', '1.0.0')).toBe(true);
    expect(isNewerVersion('v1.1.0', '1.0.9')).toBe(true);
    expect(isNewerVersion('v2.0.0', '1.99.99')).toBe(true);
    expect(isNewerVersion('v1.0.0', '1.0.0')).toBe(false);
    expect(isNewerVersion('v0.9.9', '1.0.0')).toBe(false);
    expect(isNewerVersion('1.0.0', '1.0.0-beta.1')).toBe(true);
    expect(isNewerVersion('1.0.0-beta.1', '1.0.0')).toBe(false);
    expect(isNewerVersion('latest', '1.0.0')).toBe(false);
    expect(isNewerVersion('1.0.1', '1.0.0')).toBe(true);
  });

  it('extracts SemVer versions from portable asset filenames', () => {
    expect(extractVersionFromAssetName('PackItUp-Portable-1.0.1.exe')).toBe('1.0.1');
    expect(extractVersionFromAssetName('PackItUp-Portable-1.2.3-beta.1.exe')).toBe('1.2.3-beta.1');
    expect(extractVersionFromAssetName('PackItUp-Portable.exe')).toBeNull();
    expect(extractVersionFromAssetName(null)).toBeNull();
  });

  it('resolves GitHub owner and repo from build.publish or repository URL', () => {
    expect(
      resolveGitHubRepo({
        build: {
          publish: [{ provider: 'github', owner: 'beep-arkei', repo: 'PackItUp' }],
        },
      })
    ).toEqual({ owner: 'beep-arkei', repo: 'PackItUp' });

    expect(
      resolveGitHubRepo({
        repository: { type: 'git', url: 'https://github.com/acme/my-app.git' },
      })
    ).toEqual({ owner: 'acme', repo: 'my-app' });

    expect(resolveGitHubRepo({})).toBeNull();
  });

  it('cleans GitHub/electron-updater HTML release notes into readable text/markdown', () => {
    const githubHtml =
      '<p>Automatically rebuilt from the latest commit on <code>main</code> (<a class="commit-link" data-hovercard-type="commit" data-hovercard-url="https://github.com/beep-arkei/PackItUp/commit/dee50a6bd95854da3e22eb05377c4288" href="https://github.com/beep-arkei/PackItUp/commit/dee50a6bd95854da3e22eb05377c4288">dee50a6</a>).</p>';
    expect(cleanReleaseNotes(githubHtml)).toBe(
      'Automatically rebuilt from the latest commit on `main` (dee50a6).'
    );
  });

  it('converts HTML headings, lists, and entities cleanly', () => {
    const html =
      '<h3>What&#39;s New</h3><ul><li>Fixed &amp; improved &quot;Updater&quot;</li><li>Escaped &lt;tags&gt; &amp;&nbsp;overflow</li></ul>';
    expect(cleanReleaseNotes(html)).toBe(
      '### What\'s New\n\n- Fixed & improved "Updater"\n\n- Escaped <tags> & overflow'
    );
  });

  it('handles electron-updater array-of-objects and empty release notes', () => {
    expect(
      cleanReleaseNotes([
        { version: '1.0.9', note: '<p>First note with <code>code</code></p>' },
        { version: '1.0.8', note: '<ul><li>Older fix</li></ul>' },
      ])
    ).toBe('First note with `code`\n\n- Older fix');

    expect(cleanReleaseNotes(null)).toBeNull();
    expect(cleanReleaseNotes(undefined)).toBeNull();
    expect(cleanReleaseNotes('   \n  ')).toBeNull();
    expect(cleanReleaseNotes('<p>  </p>')).toBeNull();
  });

  it('parses electron-builder latest.yml metadata safely', () => {
    const raw =
      'version: 1.1.7\r\nfiles:\r\n  - url: PackItUp-Setup-1.1.7.exe\r\n    size: 100831838\r\npath: PackItUp-Setup-1.1.7.exe\r\n';
    expect(parseLatestYml(raw)).toEqual({
      version: '1.1.7',
      path: 'PackItUp-Setup-1.1.7.exe',
      size: 100831838,
    });
    expect(parseLatestYml('version: not-semver\npath: foo.exe\n')).toBeNull();
    expect(parseLatestYml('')).toBeNull();
  });

  it('picks the best non-draft release containing Windows .exe assets and resolves display version', () => {
    const emptyLatest: ReleaseMetadata = {
      tag_name: 'latest',
      html_url: 'https://github.com/beep-arkei/PackItUp/releases/tag/latest',
      assets: [],
    };
    const draftWithExe: ReleaseMetadata = {
      tag_name: 'v9.9.9',
      draft: true,
      html_url: 'https://github.com/beep-arkei/PackItUp/releases/tag/v9.9.9',
      assets: [
        { name: 'PackItUp-Setup-9.9.9.exe', size: 100, browser_download_url: 'https://example.com/s.exe' },
      ],
    };
    const validRelease: ReleaseMetadata = {
      tag_name: 'latest',
      html_url: 'https://github.com/beep-arkei/PackItUp/releases/tag/latest',
      assets: [
        { name: 'PackItUp-Setup-1.1.7.exe', size: 1000, browser_download_url: 'https://example.com/setup.exe' },
        { name: 'PackItUp-Portable-1.1.7.exe', size: 900, browser_download_url: 'https://example.com/portable.exe' },
      ],
    };

    const picked = pickBestWindowsRelease([emptyLatest, draftWithExe, validRelease]);
    expect(picked).toBe(validRelease);
    const { setupAsset, portableAsset } = findWindowsAssets(picked!.assets);
    expect(setupAsset?.name).toBe('PackItUp-Setup-1.1.7.exe');
    expect(portableAsset?.name).toBe('PackItUp-Portable-1.1.7.exe');
    expect(resolveReleaseDisplayVersion(picked, setupAsset, portableAsset)).toBe('v1.1.7');
    expect(
      resolveReleaseDisplayVersion({ ...validRelease, tag_name: 'v2.0.0' }, setupAsset, portableAsset)
    ).toBe('v2.0.0');
  });
});
