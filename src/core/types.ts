export type AssetStatus = 'vanilla' | 'wip' | 'completed' | 'ignored';

export type AssetCategory =
  | 'blocks'
  | 'items'
  | 'entities'
  | 'particles'
  | 'gui'
  | 'environment'
  | 'sounds'
  | 'music'
  | 'models'
  | 'lang';

export type MediaType = 'texture' | 'audio' | 'model' | 'blockstate' | 'text' | 'mcmeta' | 'data';

export type TreeTagKey = 'mediaType' | 'domain' | 'subject' | 'variant';

export type NavViewMode =
  | 'explorer'
  | 'plain'
  | 'tree'
  | 'subjects'
  | 'grid'
  | 'issues';

export type ThemeId =
  | 'midnight-studio'
  | 'obsidian-slate'
  | 'creeper-moss'
  | 'high-contrast-light';

export type StorageMode = 'native-windows' | 'chromium-fsa' | 'universal';

export type BaseMode = 'vanilla' | 'existing-overwrite' | 'existing-copy' | 'blank';

export interface JarRecord {
  id: string;
  fileName: string;
  versionName: string;
  packFormat: number;
  minFormat?: [number, number] | number;
  maxFormat?: [number, number] | number;
  assetCount: number;
  sizeBytes: number;
  importedAt: number;
}

export interface StoredBinary {
  key: string; // `${jarId}::${path}` or `${projectId}::${path}`
  ownerId: string;
  path: string;
  data: ArrayBuffer;
  mimeType: string;
  width?: number;
  height?: number;
  updatedAt: number;
}

export interface AssetMetadataTags {
  mediaType: MediaType;
  domain: string;
  subject: string;
  variant: string;
  category: AssetCategory;
  checkResolution: boolean;
}

export interface AssetEntry {
  path: string; // e.g., "assets/minecraft/textures/block/stone.png" or "pack.mcmeta"
  tags: AssetMetadataTags;
  status: AssetStatus;
  edited: boolean;
  source: 'vanilla' | 'edit' | 'custom';
  width?: number;
  height?: number;
  sizeBytes: number;
  hasMcmeta?: boolean;
}

export interface ProjectConfig {
  id: string;
  name: string;
  description: string; // 2-line MOTD with § codes
  versionName: string;
  packFormat: number;
  minFormat?: [number, number] | number;
  maxFormat?: [number, number] | number;
  targetResolution: number; // 16..512
  resolutionOverrides?: Record<string, number>; // Per-texture grid resolution overrides (e.g., 32, 64, 128)
  enabledCategories: AssetCategory[];
  baseMode: BaseMode;
  jarId: string | null;
  packIconBase64?: string | null; // Strictly user-uploaded pack.png only
  statuses: Record<string, AssetStatus>;
  customPaths: string[]; // Paths added beyond the base JAR (imports, custom textures, pack.mcmeta, etc.)
  createdAt: number;
  updatedAt: number;
  sourcePackName?: string;
}

export interface ValidationIssue {
  id: string;
  path: string;
  severity: 'error' | 'warning';
  code: 'resolution-mismatch' | 'invalid-mcmeta' | 'invalid-json' | 'invalid-font' | 'invalid-properties' | 'missing-texture' | 'missing-model' | 'migration-warning';
  message: string;
}

export type UiFontSize = 'compact' | 'default' | 'large' | 'xlarge';

export const UI_SCALE_STEPS = [80, 90, 100, 110, 125, 140, 150] as const;

export interface PreferencesState {
  theme: ThemeId;
  customAccent: string | null;
  showStatusHighlights: boolean;
  separateEdited: boolean;
  treeTagOrder: TreeTagKey[];
  gridSize: number;
  dismissedOggBanner: boolean;
  pushMode: 'auto-reload' | 'silent';
  pushReturnFocus: boolean;
  uiScale: number;
  fontSize: UiFontSize;
  watchExternalPackChanges: boolean;
}

export interface StatusBarTelemetry {
  cursorX: number | null;
  cursorY: number | null;
  zoom: number | null;
  resolution: string | null;
}

export interface CategoryMeta {
  id: AssetCategory;
  label: string;
  shortLabel: string;
  pathHint: string;
}

export const ALL_CATEGORIES: CategoryMeta[] = [
  { id: 'blocks', label: 'Block Textures', shortLabel: 'Blocks', pathHint: 'textures/block/' },
  { id: 'items', label: 'Item Textures', shortLabel: 'Items', pathHint: 'textures/item/' },
  { id: 'entities', label: 'Mob / Entity Textures', shortLabel: 'Entities', pathHint: 'textures/entity/' },
  { id: 'particles', label: 'Particles', shortLabel: 'Particles', pathHint: 'textures/particle/' },
  { id: 'gui', label: 'GUI & HUD', shortLabel: 'GUI', pathHint: 'textures/gui/' },
  { id: 'environment', label: 'Environment / Colormaps', shortLabel: 'Environment', pathHint: 'textures/colormap/, environment/' },
  { id: 'sounds', label: 'Sound Effects', shortLabel: 'Sounds', pathHint: 'sounds/' },
  { id: 'music', label: 'Music', shortLabel: 'Music', pathHint: 'sounds/music/' },
  { id: 'models', label: 'Block / Item 3D Models', shortLabel: 'Models', pathHint: 'models/, blockstates/' },
  { id: 'lang', label: 'In-Game Texts & Language', shortLabel: 'Lang & Text', pathHint: 'lang/, texts/, font/' },
];

export const DEFAULT_PREFERENCES: PreferencesState = {
  theme: 'midnight-studio',
  customAccent: null,
  showStatusHighlights: true,
  separateEdited: false,
  treeTagOrder: ['mediaType', 'domain', 'subject', 'variant'],
  gridSize: 64,
  dismissedOggBanner: false,
  pushMode: 'auto-reload',
  pushReturnFocus: false,
  uiScale: 100,
  fontSize: 'default',
  watchExternalPackChanges: false,
};

export const RESOLUTION_OPTIONS = [16, 32, 64, 128, 256, 512];
