export type HelpSectionId =
  | 'quick-start'
  | 'editors'
  | 'live-reload'
  | 'faqs'
  | 'shortcuts';

export interface EditorMiniGuide {
  id: 'pixel' | 'audio' | 'models' | 'navigation';
  title: string;
  shortLabel: string;
  summary: string;
  points: string[];
  keywords: string[];
}

export interface HelpFaqItem {
  id: string;
  question: string;
  answer: string;
  keywords: string[];
  action?: 'open-roadmap' | 'open-validation';
  actionLabel?: string;
}

export type ShortcutScope = 'Global' | 'Pixel Studio' | 'Audio Splicer' | 'Live Reload';

export interface HelpShortcutItem {
  keys: string[];
  action: string;
  scope: ShortcutScope;
}

export const EDITOR_MINI_GUIDES: EditorMiniGuide[] = [
  {
    id: 'pixel',
    title: 'Pixel Studio & Pixelize',
    shortLabel: 'Pixel Studio',
    summary:
      'Nearest-neighbor multi-layer pixel canvas locked to your texture resolution with non-destructive grading, animated .mcmeta timelines, and on-demand 3D previews.',
    points: [
      'Stack layers with visibility, opacity, duplicate, reorder, and merge down—backed by 50-step Undo/Redo.',
      'Toggle X/Y symmetry mirrors for tools, weapons, armor, and symmetric block faces.',
      'Use Pixelize to convert high-res images into pack-scaled pixel art with Median-Cut palettes, dithering, and Alpha Cutoff for crisp cutout edges (no blurry halos).',
      'Edit vertical spritesheet strips in the .mcmeta tab (drag to reorder frames, set tick frametime, preview live FPS).',
      'Click "Preview in 3D" only when needed to inspect live block cubes, extruded voxel items, or entity UV boxes.',
    ],
    keywords: ['pixel', 'layer', 'mirror', 'symmetry', 'mcmeta', 'animation', 'pixelize', 'alpha', 'cutoff', '3d', 'preview', 'dither', 'quantize'],
  },
  {
    id: 'audio',
    title: 'Audio Splicer & Mic Cleanup',
    shortLabel: 'Audio & Mic',
    summary:
      'Clipchamp-style waveform editor with live microphone recording, noise profile subtraction, adaptive gating, and client-side WASM Ogg/Vorbis encoding.',
    points: [
      'Press S to split clips at the playhead, drag trim handles, and dial Speed (0.25x–3x), Pitch (-12 to +12 st), and Gain (0–200%).',
      'Click "Record Mic" to capture directly with Live Noise Cancelling, optional 3-2-1 countdown, and a segmented VU meter with CLIP indicator.',
      'In "Noise Cleanup", Shift+drag a quiet region (or auto-detect the quietest 250ms) and click "Capture Noise Print" for STFT spectral reduction.',
      'Combine the Adaptive Noise Gate, High-Pass/Low-Pass filters, and Auto-Normalize (-1 dB), auditioning live via the Original/Cleaned A/B bypass toggle.',
      'Saving encodes automatically to Minecraft-compatible .ogg (Vorbis) via wasm-media-encoders with zero server uploads.',
    ],
    keywords: ['audio', 'sound', 'ogg', 'vorbis', 'mic', 'microphone', 'record', 'noise', 'cleanup', 'gate', 'spectral', 'split', 'pitch', 'speed', 'sounds.json'],
  },
  {
    id: 'models',
    title: '3D Models, Blockstates & Text',
    shortLabel: 'Models & Text',
    summary:
      'Visual editors for block/item models, randomized blockstate weights, language tooltips, splashes, pack.mcmeta, biome colormaps, and custom fonts.',
    points: [
      'Adjust 1st/3rd person, GUI, Ground, and Item Frame display transforms with sliders while previewing cuboids in Three.js.',
      'Balance blockstate variant weights with percentage sliders and test distributions using "Roll Random Preview".',
      'Edit lang/*.json side-by-side (Vanilla vs Custom) with one-click § color/formatting buttons and live dark-purple Minecraft tooltip previews.',
      'Sample and edit 256×256 grass/foliage biome colormaps using climate pins (Plains, Forest, Jungle, Swamp, Desert, Taiga, Cherry Grove).',
      'Map bitmap Unicode glyphs in font/*.json with ascent/height sliders and live chat previews.',
    ],
    keywords: ['model', '3d', 'blockstate', 'weight', 'lang', 'language', 'tooltip', 'color', 'section', 'splash', 'pack.mcmeta', 'colormap', 'biome', 'font', 'glyph'],
  },
  {
    id: 'navigation',
    title: 'Navigation & Progress Tracking',
    shortLabel: 'Navigation',
    summary:
      'Six specialized navigation views plus 4-state progress tracking to organize thousands of Minecraft assets effortlessly.',
    points: [
      'Switch between File Explorer, Plain List, Dynamic Tag Tree, Subject Grouping, Contact Sheet Grid, and Issues & Validation.',
      'In Dynamic Tag Tree, drag [MediaType], [Domain], [Subject], and [Variant] pills to reorganize the entire hierarchy live.',
      'Subject Grouping pairs textures, .ogg sounds, and models for the same object (e.g., Creeper) with mini completion counters.',
      'Toggle "Separate Edited & Saved Resources" to pin WIP/Completed items above remaining Vanilla files.',
      'Multi-select checkboxes unlock batch actions: Mark Completed, Ignore, Reset to Vanilla, and Batch Values color grading.',
    ],
    keywords: ['navigation', 'explorer', 'plain', 'tree', 'tag', 'pill', 'subject', 'grid', 'contact sheet', 'validation', 'issues', 'progress', 'status', 'wip', 'completed'],
  },
];

export const HELP_FAQS: HelpFaqItem[] = [
  {
    id: 'why-jar',
    question: 'Why do I need to select a Minecraft .jar file? Does PackItUp include vanilla textures?',
    answer:
      'Minecraft’s original textures, sounds, and models are copyrighted by Mojang/Microsoft, so PackItUp legally bundles zero built-in assets—not even as fallbacks. Selecting your own local client .jar (found inside %APPDATA%\\.minecraft\\versions\\<version>\\<version>.jar) lets PackItUp read real vanilla assets into your local IndexedDB cache with zero uploads.',
    keywords: ['jar', 'vanilla', 'textures', 'copyright', 'legal', 'appdata', 'versions', 'included', 'empty', 'blank'],
  },
  {
    id: 'save-export-push',
    question: 'What is the difference between Save (.packitup), Export (.zip), and Push to Game?',
    answer:
      'Save (.packitup, Ctrl+S) creates a tiny delta project archive containing only project.json plus your modified/imported files—ideal for backups and continuing work later. Export (.zip) compiles a standalone Minecraft-ready resource pack you can share publicly. Push to Game (Ctrl+Shift+P) delta-syncs only changed files into an uncompressed folder inside resourcepacks/ so you can test edits live while Minecraft is running.',
    keywords: ['save', 'packitup', 'delta', 'export', 'zip', 'push', 'game', 'difference', 'resourcepacks'],
  },
  {
    id: 'why-ogg',
    question: 'Why does Minecraft require .ogg audio and can I upload .mp3 / .wav?',
    answer:
      'Minecraft: Java Edition’s OpenAL sound engine only plays Ogg Vorbis (.ogg) audio files. You can freely import .mp3, .wav, .flac, or record straight from your microphone—PackItUp automatically converts and encodes everything into real .ogg (Vorbis) client-side via WebAssembly when you click Save .ogg.',
    keywords: ['ogg', 'vorbis', 'mp3', 'wav', 'flac', 'audio', 'sound', 'convert', 'upload', 'minecraft'],
  },
  {
    id: 'firefox-zip',
    question: 'Why does Firefox ask me to download .zip files instead of writing directly to resourcepacks/?',
    answer:
      'Firefox does not implement the Chromium File System Access API (showDirectoryPicker), so web pages in Firefox cannot write directly into your local folders for security reasons. In Firefox, PackItUp runs in Universal Mode using standard file pickers and JSZip downloads. For direct one-click resourcepacks/ syncing and auto-reload, use Chromium or the PackItUp Windows .exe app.',
    keywords: ['firefox', 'browser', 'chromium', 'zip', 'download', 'folder', 'resourcepacks', 'universal', 'mode'],
  },
  {
    id: 'mob-models',
    question: "Why can't I edit 3D mob models yet?",
    answer:
      'Vanilla Minecraft: Java Edition does not natively support custom entity geometry in standard resource packs—custom mob shapes require OptiFine or Entity Model Features (EMF) .jem/.jpm files. Support for a dedicated .jem 3D Custom Mob Model Editor is planned as Milestone 01 on our Roadmap.',
    keywords: ['mob', 'entity', '3d', 'model', 'jem', 'optifine', 'emf', 'roadmap', 'custom'],
    action: 'open-roadmap',
    actionLabel: 'View Roadmap',
  },
  {
    id: 'live-reload-safe',
    question: 'Is the Windows .exe Live Reload (F3 + T) safe for my Minecraft account?',
    answer:
      'Yes. PackItUp never injects into Minecraft’s memory, never modifies game JARs, and never spawns hidden PowerShell/cmd scripts. It uses lightweight direct Win32 calls (koffi → user32.dll) strictly to focus a verified GLFW30 Minecraft window and send standard keyboard scan codes for F3 + T—the exact same shortcut you press manually.',
    keywords: ['safe', 'ban', 'account', 'live reload', 'f3', 'exe', 'windows', 'koffi', 'sendinput', 'defender', 'antivirus'],
  },
  {
    id: 'purple-black',
    question: 'My custom texture shows up as purple-and-black checkers in Minecraft—how do I fix it?',
    answer:
      'The missing-texture checkerboard means Minecraft hit a broken JSON syntax error, a mismatched model texture path, an invalid .png.mcmeta animation height (height must be an exact multiple of width), or a non-power-of-two/corrupt image. Open the Issues & Validation View (alert icon in the left navigation pane) to spot and jump straight to every flagged asset.',
    keywords: ['purple', 'black', 'checker', 'missing', 'broken', 'texture', 'validation', 'issues', 'mcmeta', 'json', 'fix'],
    action: 'open-validation',
    actionLabel: 'Open Issues & Validation View',
  },
];

export const HELP_SHORTCUTS: HelpShortcutItem[] = [
  { keys: ['F1'], action: 'Open / Close Help Center', scope: 'Global' },
  { keys: ['Ctrl', 'S'], action: 'Save delta .packitup project', scope: 'Global' },
  { keys: ['Ctrl', 'Shift', 'P'], action: 'Push to Game (delta sync + reload)', scope: 'Live Reload' },
  { keys: ['F3', 'P'], action: 'Disable Pause on Lost Focus (inside Minecraft)', scope: 'Live Reload' },
  { keys: ['F3', 'T'], action: 'Reload Resource Packs (inside Minecraft)', scope: 'Live Reload' },
  { keys: ['Ctrl', 'Z'], action: 'Undo last edit', scope: 'Pixel Studio' },
  { keys: ['Ctrl', 'Y'], action: 'Redo edit', scope: 'Pixel Studio' },
  { keys: ['Ctrl', 'V'], action: 'Paste image from clipboard (triggers Pixelize if mismatched)', scope: 'Pixel Studio' },
  { keys: ['Alt', 'Click'], action: 'Eyedropper sample pixel color', scope: 'Pixel Studio' },
  { keys: ['Space'], action: 'Hold to pan canvas viewport', scope: 'Pixel Studio' },
  { keys: ['Shift', 'Drag'], action: 'Fine precision rotary dial adjustment', scope: 'Pixel Studio' },
  { keys: ['Double-Click'], action: 'Reset rotary dial to default value', scope: 'Pixel Studio' },
  { keys: ['Space'], action: 'Play / Pause waveform preview', scope: 'Audio Splicer' },
  { keys: ['S'], action: 'Split audio segment at playhead', scope: 'Audio Splicer' },
  { keys: ['Shift', 'Drag'], action: 'Select quiet noise region on waveform', scope: 'Audio Splicer' },
  { keys: ['Ctrl', 'Z'], action: 'Undo audio splice or cleanup commit', scope: 'Audio Splicer' },
];

export interface HelpSearchResults {
  guides: EditorMiniGuide[];
  faqs: HelpFaqItem[];
  shortcuts: HelpShortcutItem[];
  matchesLiveReload: boolean;
  matchesQuickStart: boolean;
  totalCount: number;
}

export function searchHelpItems(rawQuery: string): HelpSearchResults {
  const q = rawQuery.trim().toLowerCase();
  if (!q) {
    return {
      guides: EDITOR_MINI_GUIDES,
      faqs: HELP_FAQS,
      shortcuts: HELP_SHORTCUTS,
      matchesLiveReload: true,
      matchesQuickStart: true,
      totalCount: EDITOR_MINI_GUIDES.length + HELP_FAQS.length + HELP_SHORTCUTS.length,
    };
  }

  const terms = q.split(/\s+/).filter(Boolean);
  const matchAll = (haystack: string) => terms.every((t) => haystack.includes(t));

  const guides = EDITOR_MINI_GUIDES.filter((g) =>
    matchAll(`${g.title} ${g.summary} ${g.points.join(' ')} ${g.keywords.join(' ')}`.toLowerCase())
  );
  const faqs = HELP_FAQS.filter((f) =>
    matchAll(`${f.question} ${f.answer} ${f.keywords.join(' ')}`.toLowerCase())
  );
  const shortcuts = HELP_SHORTCUTS.filter((s) =>
    matchAll(`${s.keys.join(' ')} ${s.action} ${s.scope}`.toLowerCase())
  );

  const matchesLiveReload = matchAll(
    'live reload f3+t f3+p ctrl+shift+p push to game delta sync uncompressed folder glfw30 sendinput koffi admin uipi pause chat'
  );
  const matchesQuickStart = matchAll(
    'quick start windows exe browser firefox chromium jar appdata indexeddb save packitup export zip push to game'
  );

  return {
    guides,
    faqs,
    shortcuts,
    matchesLiveReload,
    matchesQuickStart,
    totalCount:
      guides.length +
      faqs.length +
      shortcuts.length +
      (matchesLiveReload ? 1 : 0) +
      (matchesQuickStart ? 1 : 0),
  };
}
