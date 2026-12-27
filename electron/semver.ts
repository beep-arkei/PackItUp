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

const NAMED_HTML_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-fA-F]+);/g, (_match, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : _match;
    })
    .replace(/&#(\d+);/g, (_match, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : _match;
    })
    .replace(/&([a-zA-Z]+);/g, (match, name: string) => {
      const key = name.toLowerCase();
      return Object.prototype.hasOwnProperty.call(NAMED_HTML_ENTITIES, key)
        ? NAMED_HTML_ENTITIES[key]
        : match;
    });
}

function htmlToPlainMarkdown(raw: string): string {
  let text = raw.replace(/\r\n?/g, '\n');

  // Preserve inline code as backticks
  text = text.replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, (_m, inner: string) => `\`${inner}\``);

  // Convert headings to markdown-style headings
  text = text.replace(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/gi, (_m, inner: string) => `\n### ${inner}\n`);

  // Convert anchor tags to their readable text only (strips href/class/data-hovercard-*)
  text = text.replace(/<a\b[^>]*>([\s\S]*?)<\/a>/gi, '$1');

  // Convert list items and structural breaks to newlines/bullets
  text = text.replace(/<li\b[^>]*>/gi, '\n- ');
  text = text.replace(/<\/li>/gi, '\n');
  text = text.replace(/<br\s*\/?>/gi, '\n');
  text = text.replace(/<\/(?:p|div|ul|ol|blockquote|tr)>/gi, '\n');

  // Strip all remaining HTML tags
  text = text.replace(/<[^>]+>/g, '');

  // Decode HTML entities after stripping tags so literal `<`/`>` stay safe text
  text = decodeHtmlEntities(text);

  // Normalize per-line whitespace and collapse excessive blank lines
  const lines = text.split('\n').map((line) => line.replace(/[ \t]+/g, ' ').trim());
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Safely converts `electron-updater` release notes (string HTML, Markdown, or
 * `{ version, note }[]` arrays) into clean, readable text/Markdown without using `innerHTML`.
 */
export function cleanReleaseNotes(raw: unknown): string | null {
  let combined = '';

  if (typeof raw === 'string') {
    combined = raw;
  } else if (Array.isArray(raw)) {
    combined = raw
      .map((entry) => {
        if (typeof entry === 'string') return entry;
        if (entry && typeof entry === 'object' && 'note' in entry) {
          return String((entry as { note?: unknown }).note ?? '');
        }
        return '';
      })
      .filter((part) => part.trim().length > 0)
      .join('\n\n');
  } else {
    return null;
  }

  const cleaned = htmlToPlainMarkdown(combined);
  return cleaned.length > 0 ? cleaned : null;
}

export interface LatestYmlMeta {
  version: string;
  path: string;
  size: number | null;
}

/**
 * Safely parses `electron-builder`'s `latest.yml` metadata without external YAML dependencies.
 */
export function parseLatestYml(raw: string | null | undefined): LatestYmlMeta | null {
  if (!raw || typeof raw !== 'string') return null;
  const lines = raw.replace(/\r\n?/g, '\n').split('\n');
  let version = '';
  let filePath = '';
  let firstUrl = '';
  let size: number | null = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    if (!version) {
      const m = trimmed.match(/^version:\s*['"]?([^'"\s]+)['"]?$/i);
      if (m) version = m[1].trim();
    }
    if (!filePath) {
      const m = trimmed.match(/^path:\s*['"]?([^'"]+?)['"]?$/i);
      if (m) filePath = m[1].trim();
    }
    if (!firstUrl) {
      const m = trimmed.match(/^-\s*url:\s*['"]?([^'"]+?)['"]?$/i);
      if (m) firstUrl = m[1].trim();
    }
    if (size === null) {
      const m = trimmed.match(/^size:\s*(\d+)$/i);
      if (m) {
        const parsed = Number(m[1]);
        if (Number.isFinite(parsed) && parsed > 0) size = parsed;
      }
    }
  }

  const chosenPath = filePath || firstUrl;
  if (!version || !parseSemver(version) || !chosenPath) return null;
  return { version: version.replace(/^v/i, ''), path: chosenPath, size };
}
