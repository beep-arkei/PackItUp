export const TITLE_SCREEN_STUDIO_PATH = '__studio__/title-screen';

export type TitleScreenTab = 'panorama' | 'logo' | 'loading' | 'splashes' | 'buttons';

export interface PanoramaFaceMeta {
  index: 0 | 1 | 2 | 3 | 4 | 5;
  label: string;
  axis: string;
  path: string;
}

export const PANORAMA_FACES: PanoramaFaceMeta[] = [
  { index: 0, label: 'Front', axis: '-Z', path: 'assets/minecraft/textures/gui/title/background/panorama_0.png' },
  { index: 1, label: 'Right', axis: '+X', path: 'assets/minecraft/textures/gui/title/background/panorama_1.png' },
  { index: 2, label: 'Back', axis: '+Z', path: 'assets/minecraft/textures/gui/title/background/panorama_2.png' },
  { index: 3, label: 'Left', axis: '-X', path: 'assets/minecraft/textures/gui/title/background/panorama_3.png' },
  { index: 4, label: 'Top', axis: '+Y', path: 'assets/minecraft/textures/gui/title/background/panorama_4.png' },
  { index: 5, label: 'Bottom', axis: '-Y', path: 'assets/minecraft/textures/gui/title/background/panorama_5.png' },
];

export const TITLE_SCREEN_PATHS = {
  panoramaFaces: PANORAMA_FACES.map((f) => f.path),
  panoramaOverlay: 'assets/minecraft/textures/gui/title/background/panorama_overlay.png',
  logo: 'assets/minecraft/textures/gui/title/minecraft.png',
  edition: 'assets/minecraft/textures/gui/title/edition.png',
  loadingLogo: 'assets/minecraft/textures/gui/title/mojangstudios.png',
  splashes: 'assets/minecraft/texts/splashes.txt',
  langEnUs: 'assets/minecraft/lang/en_us.json',
  modernButtons: {
    normal: 'assets/minecraft/textures/gui/sprites/widget/button.png',
    highlighted: 'assets/minecraft/textures/gui/sprites/widget/button_highlighted.png',
    disabled: 'assets/minecraft/textures/gui/sprites/widget/button_disabled.png',
  },
  legacyWidgets: 'assets/minecraft/textures/gui/widgets.png',
} as const;

export interface TitleMenuLangKeyMeta {
  key: string;
  label: string;
  fallback: string;
}

export const TITLE_MENU_LANG_KEYS: TitleMenuLangKeyMeta[] = [
  { key: 'menu.singleplayer', label: 'Singleplayer', fallback: 'Singleplayer' },
  { key: 'menu.multiplayer', label: 'Multiplayer', fallback: 'Multiplayer' },
  { key: 'menu.online', label: 'Minecraft Realms', fallback: 'Minecraft Realms' },
  { key: 'menu.options', label: 'Options', fallback: 'Options...' },
  { key: 'menu.quit', label: 'Quit Game', fallback: 'Quit Game' },
];

export function isTitleScreenAssetPath(path: string): boolean {
  const lower = path.replace(/\\/g, '/').toLowerCase();
  if (lower.includes('assets/minecraft/textures/gui/title/background/panorama_')) return true;
  return (
    lower === TITLE_SCREEN_PATHS.logo ||
    lower === TITLE_SCREEN_PATHS.edition ||
    lower === TITLE_SCREEN_PATHS.loadingLogo ||
    lower === TITLE_SCREEN_PATHS.splashes ||
    lower === TITLE_SCREEN_PATHS.modernButtons.normal ||
    lower === TITLE_SCREEN_PATHS.modernButtons.highlighted ||
    lower === TITLE_SCREEN_PATHS.modernButtons.disabled ||
    lower === TITLE_SCREEN_PATHS.legacyWidgets
  );
}

export function getTitleScreenTabForPath(path: string): TitleScreenTab {
  const lower = path.replace(/\\/g, '/').toLowerCase();
  if (lower.includes('panorama_')) return 'panorama';
  if (lower === TITLE_SCREEN_PATHS.logo || lower === TITLE_SCREEN_PATHS.edition) return 'logo';
  if (lower === TITLE_SCREEN_PATHS.loadingLogo) return 'loading';
  if (lower === TITLE_SCREEN_PATHS.splashes) return 'splashes';
  return 'buttons';
}

let pendingStudioHandoff: { tab: TitleScreenTab; previewLoading?: boolean } | null = null;

export function setPendingTitleScreenTab(tab: TitleScreenTab, previewLoading = false): void {
  pendingStudioHandoff = { tab, previewLoading };
}

export function consumePendingTitleScreenTab(): { tab: TitleScreenTab; previewLoading?: boolean } | null {
  const val = pendingStudioHandoff;
  pendingStudioHandoff = null;
  return val;
}
