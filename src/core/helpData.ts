export type HelpSectionId =
  | 'quick-start'
  | 'editors'
  | 'live-reload'
  | 'faqs'
  | 'shortcuts';

export interface EditorMiniGuide {
  id: 'pixel' | 'pbr' | 'audio' | 'models' | 'items' | 'hud-gui' | 'paintings-equipment' | 'diorama' | 'font-emoji' | 'extensions' | 'pack-tools' | 'quick-tweaks' | 'release-toolkit' | 'media-bin' | 'navigation';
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
  action?: 'open-validation';
  actionLabel?: string;
}

export type ShortcutScope = 'Global' | 'Pixel Studio' | 'Audio Splicer' | 'Media Bin' | 'Live Reload';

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
      'Nearest-neighbor multi-layer pixel canvas locked to your texture resolution with selection/transform tools, Minecraft tiling utilities, blend modes, alpha lock, and right-click context menus.',
    points: [
      'Select & move with Marquee (M), Magic Wand (W), and Move/Nudge (V + Arrow keys; Shift+Arrow nudges 4px), plus Cut/Copy/Paste/Invert/Deselect.',
      'Draw & shade with Pencil (B, optional Pixel-Perfect stroke), Eraser (E), Eyedropper (I), Flood Fill (G), Color Replacer (R), Dodge & Burn (D, Shift darkens), Dither Brush, Line (L), Rectangle (U), and Ellipse (O).',
      'Use Minecraft utilities right from the top bar: 3×3 Seamless Tile Preview (T), Wrap-Around Offset, 1px Auto-Outline (outer/inner), Vanilla Ghost onion-skin overlay, Flip H/V, and Rotate 90° CW/CCW.',
      'Stack layers with visibility, opacity, Blend Modes (Normal/Multiply/Overlay/Screen/Add), Alpha Lock (lock transparency), rename, merge down, and flatten visible.',
      'Right-click the canvas, layer rows, or color swatches for native context menus (or toggle Right-Click: Paint Secondary / Eyedrop in the toolbar).',
    ],
    keywords: ['pixel', 'layer', 'mirror', 'symmetry', 'mcmeta', 'animation', 'pixelize', 'alpha', 'lock', 'blend', 'tile', 'outline', 'ghost', 'marquee', 'wand', 'dodge', 'dither', 'context menu', 'right-click'],
  },
  {
    id: 'pbr',
    title: 'Shader PBR Studio (LabPBR 1.3)',
    shortLabel: 'LabPBR 1.3',
    summary:
      'Generate, paint, and preview Iris / OptiFine LabPBR 1.3 Normal (_n.png) and Specular (_s.png) companion maps alongside diffuse textures with real-time lit 3D preview.',
    points: [
      '_n.png channels: R/G store tangent-space normals (Z reconstructed in shader), B stores crevice Ambient Occlusion, and A stores Height / POM (clamped 1–255 so alpha tests never discard pixels).',
      'Use Auto-Generate from Diffuse (Bump Strength, Edge Sharpness, Invert Height, AO Strength, Seamless Tile Wrap) or paint directly onto Height (_n.A) with live normal recomputation.',
      '_s.png channels: R = Smoothness (0 matte → 255 mirror), G = Reflectance / Metallic (0–229 dielectric F0; 230–237 hardcoded LabPBR metals: Iron, Gold, Aluminum, Chrome, Copper, Lead, Platinum, Silver).',
      '_s.png B = Porosity (0–64) / Subsurface Scattering (65–255) for foliage, snow, and ice. A = Emissive (1–254 glow strength; 255 = strictly non-emissive default).',
      'Use "Auto-Mask Bright / Ore Pixels" to make ore veins or lanterns glow, then toggle "PBR Lit Mode" and "Compare Split" in the 3D Preview (Shift+Drag moves the point light; drag Ambient to 0% to inspect glow).',
    ],
    keywords: ['pbr', 'labpbr', 'shader', 'iris', 'optifine', 'bsl', 'complementary', 'normal', 'specular', '_n.png', '_s.png', 'pom', 'height', 'ao', 'smoothness', 'roughness', 'metallic', 'porosity', 'sss', 'emissive', 'glow', 'compare split'],
  },
  {
    id: 'audio',
    title: 'Audio Splicer & Mic Cleanup',
    shortLabel: 'Audio & Mic',
    summary:
      'Multi-track BandLab-style waveform studio with Move & Range selection tools, live MC pitch jitter auditioning, Minecraft FX presets, mic recording, noise cleanup, and WASM Ogg/Vorbis encoding.',
    points: [
      'Switch between Clip Move (V) and Range Selection (R) to silence, delete, ripple-delete, loop, or capture a quiet region directly as a Noise Print.',
      'Use discoverable top toolbar buttons for Split (S), Cut/Copy/Paste/Duplicate, Ripple Delete (Shift+Del), Join/Glue (J), Auto-Trim Silence (-45 dB), Insert Silence, Reverse, and Normalize (-1 dB).',
      'Click "MC Pitch" next to Play to audition with Minecraft’s authentic random 0.85x–1.15x pitch variation.',
      'Apply 1-click Minecraft FX presets inside the FX Rack: Clean Voice, Cave / Echo, Underwater Muffled, Nether Deep Monster, Retro 8-Bit, and Radio / Walkie-Talkie.',
      'Right-click clips (Split at Cursor, Fades, Join, Mute), range selections, empty track lanes, track headers (Bounce/Freeze with FX), and the time ruler (Set Loop Start/End).',
      'Drop or import .mp4, .webm, .mov, .m4v, or .mkv videos directly onto the Audio Timeline to extract audio (native decode first, FFmpeg fallback on desktop). Invalid non-Vorbis .ogg files show a 1-click Auto-Repair banner.',
      'In sounds.json, click Browse Minecraft Sounds to Link (shared reference) or Fork Copy (isolated file for that mob/event only).',
    ],
    keywords: ['audio', 'sound', 'ogg', 'vorbis', 'mic', 'record', 'noise', 'cleanup', 'gate', 'split', 'range', 'ripple', 'join', 'glue', 'auto-trim', 'jitter', 'preset', 'fx', 'context menu', 'right-click', 'video', 'mp4', 'webm', 'mov', 'mkv', 'ffmpeg', 'repair', 'sounds.json', 'fork', 'link'],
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
    id: 'items',
    title: 'Item Model Definitions',
    shortLabel: 'Item Definitions',
    summary:
      'Visual rule tree builder for Minecraft 1.21.4+ assets/minecraft/items/*.json definitions and legacy models/item/*.json overrides with live simulation and /give test commands.',
    points: [
      'Build nested rules visually using Static Model (with tints), Select / Switch, Range Dispatch (with auto-sort), Boolean Condition, and Composite nodes.',
      'Use the Simulate State bar (STR, NUM, DMG, Display Context, Using, Flag, Broken) to highlight the active matching branch and preview the resolved 3D model live.',
      'Copy the auto-generated /give test command from the bottom strip—automatically formatted for 1.21.4+, 1.20.5–1.21.3, or legacy <1.20.5 syntax.',
      'On older packs (pack_format < 46), edit models/item/*.json overrides visually and convert them to 1.21.4+ items/*.json in one click.',
    ],
    keywords: ['item', 'definition', 'custom_model_data', 'select', 'range_dispatch', 'condition', 'composite', 'tint', 'override', 'give', 'command', 'simulate'],
  },
  {
    id: 'hud-gui',
    title: 'HUD & GUI Studio',
    shortLabel: 'HUD & GUI',
    summary:
      'Live interactive simulator for Minecraft’s in-game HUD, 11 container screens with slot safe-zone overlays, visual 9-slice .mcmeta border editing, and a 1-click Dark Mode GUI generator.',
    points: [
      'Simulate Hotbar slots (1–9 + offhand), Health Hearts (Normal/Poison/Wither/Frozen/Absorbing/Hardcore), Armor, Hunger, Air Bubbles, XP Bar, Crosshair, and Boss Bars live.',
      'Inspect 11 real container screens with toggleable 18×18px dashed slot/label/indicator safe-zone overlays so edits never misalign items.',
      'Drag border guide lines in the Visual 9-Slice Editor to write valid Minecraft 1.20.2+ .png.mcmeta scaling metadata with a live stretched preview.',
      'Run the 1-Click Dark Mode GUI Generator (Obsidian, Midnight, Pitch Black, Warm Deepslate) to recolor neutral UI grays while preserving colored flames, potions, hearts, and emeralds.',
      'Right-click any previewed sprite for instant Pixel Studio, Pixelize, Clone From..., or Reset to Vanilla actions. Supports both 1.20.2+ sprites and legacy atlas sheets.',
    ],
    keywords: ['hud', 'gui', 'hotbar', 'heart', 'armor', 'hunger', 'air', 'xp', 'crosshair', 'boss bar', 'container', 'inventory', 'chest', 'furnace', '9-slice', 'nine_slice', 'mcmeta', 'dark mode', 'recolor'],
  },
  {
    id: 'paintings-equipment',
    title: 'Paintings & 3D Armor Preview',
    shortLabel: 'Paintings & Armor',
    summary:
      'Replace Minecraft paintings at exact block aspect ratios in the Painting Wall Studio, and inspect armor, trims, elytra, and shields on an interactive 3D humanoid rig with 2D↔3D UV hover sync.',
    points: [
      'Filter all loaded paintings (classic, 1.21+, and back.png) by exact in-game block size (1×1 through 4×4) against a neutral grid or your pack’s own oak_planks.png / stone_bricks.png wall.',
      'Click "Import & Pixelize for This Painting" (or paste Ctrl+V) to launch Pixelize pre-locked to blockWidth×packRes by blockHeight×packRes with a draggable crop box.',
      'When editing armor (modern 1.21.2+ humanoid/ & humanoid_leggings/ or legacy _layer_1/_layer_2), armor trims, elytra, or shields, click "Preview in 3D" to open the on-demand 3D Equipment Viewport.',
      'Toggle individual pieces (Helmet, Chestplate, Leggings, Boots, Elytra with wing spread slider, Shield / Solo Shield), preview loaded trim overlays, and switch Idle / Walking poses.',
      'Enable UV Wireframe and hover over either the 3D mesh or the 2D Pixel Art canvas to highlight the matching UV body-part region live.',
    ],
    keywords: ['painting', 'wall', 'gallery', 'back.png', 'armor', 'equipment', 'helmet', 'chestplate', 'leggings', 'boots', 'elytra', 'shield', 'trim', 'uv', 'wireframe', '1.21.2', 'layer_1', 'layer_2', '3d'],
  },
  {
    id: 'pack-tools',
    title: 'Pack Merger & Version Upgrader',
    shortLabel: 'Merge & Upgrade',
    summary:
      'Combine multiple resource packs with a visual conflict resolver and smart JSON deep-merging, or automatically port older resource packs to modern Minecraft versions with pre-flight dry runs.',
    points: [
      'Stack 2+ packs (.zip, folder, or .packitup) in Pack Merger — drag to set priority (top = highest) and filter individual category scopes per pack.',
      'Resolve conflicts visually side-by-side: compare pixelated texture thumbnails, audition .ogg audio files, inspect line diffs, or enable Smart JSON Deep-Merge.',
      'Merge into your active project as a single undoable batch (Edit → Undo Pack Merge), or export as a brand-new .packitup project.',
      'Open Project → Upgrade / Port Pack Version... to preview every pack.mcmeta, 1.13 path rename, 1.20.2+ GUI sprite split, 1.21.2+ armor/elytra move, and 1.21.4+ item override conversion before running.',
      'Keep "Save Backup .packitup Before Upgrading" checked for safety; custom shaders and OptiFine files are never deleted and appear in Issues & Validation View.',
    ],
    keywords: ['merge', 'merger', 'combine', 'stack', 'conflict', 'diff', 'deep-merge', 'upgrade', 'upgrader', 'port', 'migrate', 'pack_format', '1.13', '1.20.2', '1.21.2', '1.21.4', 'backup', 'overrides'],
  },
  {
    id: 'quick-tweaks',
    title: 'Quick Tweaks',
    shortLabel: 'Quick Tweaks',
    summary:
      'Vanilla Tweaks–style 1-click procedural generators that transform your real loaded vanilla textures, models, and sounds in memory with live before/after previews.',
    points: [
      'PvP & Combat: Lower Fire (frame-safe vertical shifting), Shorter Swords (keeps hilt & tip silhouette), and Smaller/Lower Shield.',
      'Visual Utility & World: Transparent Pumpkin Blur, Subtle Rain & Snow, Clearer Water Overlay, Clean/Borderless Glass, and Auto-Color Matched Outlined Ores.',
      'Audio Comfort: Quieter Rain, Nether Portals, Villagers, Ghasts, Pistons/Dispensers, and Thunder — auditioned live and encoded back to valid Ogg Vorbis.',
      'Already-edited target files are flagged amber and skipped by default unless you enable "Overwrite My Existing Edits". Every run commits as one reversible Undo batch.',
    ],
    keywords: ['quick tweaks', 'vanilla tweaks', 'lower fire', 'short sword', 'pumpkin', 'glass', 'borderless', 'ore', 'outline', 'rain', 'snow', 'water', 'shield', 'quieter', 'villager', 'ghast', 'portal', 'piston', 'thunder'],
  },
  {
    id: 'release-toolkit',
    title: 'Release & Showcase Toolkit',
    shortLabel: 'Release Toolkit',
    summary:
      'Optimize PNGs losslessly on export, auto-generate Modrinth / CurseForge / Discord changelogs, and render isometric showcase cards or 360° turntable GIFs/WebMs from your edited assets.',
    points: [
      'Lossless PNG Optimizer (Export modal): runs in a Web Worker, strips ancillary metadata (tEXt/iTXt/pHYs/tIME), chooses the smallest exact color type (indexed PLTE+tRNS, grayscale, RGB, or RGBA), and preserves alpha=0 RGB bytes and LabPBR _n/_s maps.',
      'Auto-Changelog Generator (Project → Release: Changelog Generator): diffs your delta against vanilla or a previous .zip / .packitup snapshot, folds LabPBR maps under their parent texture, and exports Modrinth Markdown, CurseForge HTML/BBCode, or Discord text.',
      'Showcase Studio (Project → Release: Showcase & 3D Turntable): renders up to 16 edited blocks/items/mobs into 1920×1080, 512×512 (1-click Set as pack.png), or 1600×1200 isometric PNG cards with Solid, Pixel Grid, Transparent, or Pack Panorama Blur backdrops.',
      '3D Turntable Exporter captures seamless 360° loops (24/36/48 frames, 15–30 FPS, 256px/512px, optional transparency) encoded client-side to animated .gif or .webm.',
    ],
    keywords: ['release', 'export', 'optimize', 'lossless', 'png', 'plte', 'metadata', 'changelog', 'modrinth', 'curseforge', 'bbcode', 'discord', 'showcase', 'collage', 'turntable', 'gif', 'webm', 'pack.png', 'banner'],
  },
  {
    id: 'diorama',
    title: 'Mini Biome Diorama Preview',
    shortLabel: 'Biome Diorama',
    summary:
      'Interactive 7×7 Three.js scene sandbox pulling live from your edited textures, loaded vanilla .jar, biome colormaps, and LabPBR shader maps.',
    points: [
      'Open via View → Biome Diorama for the full sandbox, or switch the docked 3D Preview header to Diorama to watch live Pixel Studio strokes update matching blocks in real time.',
      'Switch between 3 presets: Overworld Meadow (grass cutaway, ores, oak tree, shelter, chest, torch, animated water, selectable mob), Underground Cave (deepslate, major ores, mineshaft, lantern, lava), and Nether Outpost (netherrack, basalt, blackstone, crimson nylium, glowstone, lava).',
      'Click any block to highlight it, jump directly to Open in Pixel Studio, or use the Custom Block Swapper to test any block texture in your pack in that slot.',
      'Control Time of Day (Noon, Sunset, Night, Pitch Black) and Biome Tint (Plains through Cherry Grove, reading real colormap/grass.png and foliage.png when loaded). Toggle Enable PBR Materials to inspect LabPBR specular and emissive glow.',
      'Click Capture PNG for a crisp snapshot; the render loop pauses automatically whenever the tab is hidden or scrolled out of view.',
    ],
    keywords: ['diorama', 'biome', 'sandbox', 'overworld', 'cave', 'mine', 'nether', 'time of day', 'sunset', 'night', 'pitch black', 'colormap', 'grass', 'foliage', 'swap', 'screenshot', 'png', 'pbr'],
  },
  {
    id: 'font-emoji',
    title: 'Font & Emoji Studio',
    shortLabel: 'Font & Emojis',
    summary:
      'Create custom PUA Unicode chat emojis, sprite-sheet glyph grids, .ttf/.otf TrueType font imports, and negative-space HUD offsets with a 4-context live Minecraft text sandbox.',
    points: [
      'Auto-allocates collision-free Private Use Area codepoints (U+E000–U+F8FF) for single 1×1 icons or multi-character sprite-sheet grids (e.g. 4×4).',
      'Upload PNGs, paste images (Ctrl+V), Pixelize oversized art (8×8–32×32), or click Draw in Pixel Studio to create a blank transparent glyph canvas.',
      'Adjust ascent and height with a zoomed live baseline alignment overlay; flags ascent > height crashes immediately with a 1-click fix.',
      'Import .ttf or .otf fonts stored in assets/minecraft/font/ with live browser FontFace previews, size/oversample/shift/skip controls, and 1-click HUD negative space presets (-1 to -32px).',
      'Copy the raw character, \\uE000 escape, or /tellraw test command with one click, and audition § color codes + custom emojis across Chat Box, Item Tooltip, Wooden Sign, and Actionbar / Title previews.',
    ],
    keywords: ['font', 'emoji', 'unicode', 'pua', 'e000', 'bitmap', 'glyph', 'ttf', 'otf', 'truetype', 'space', 'negative', 'ascent', 'height', 'tellraw', 'tooltip', 'sign', 'chat', 'actionbar', 'sprite sheet'],
  },
  {
    id: 'extensions',
    title: 'CTM & Modded Extensions',
    shortLabel: 'CTM / ETF',
    summary:
      'Build Connected Textures (Continuity / OptiFine), Random & Nametag Mob Variants (ETF / OptiFine), and standalone _e.png emissive overlays without hand-writing .properties files.',
    points: [
      'Connected Textures (CTM): supports Compact (5-tile guided template), Full (47-tile with 1-click Auto-Generate from 5 Compact), Horizontal/Vertical (4 tiles), Random/Weighted, and Repeating (W×H) patterns.',
      'Test neighbor connections live on the interactive 5×5 CTM Grid Tester (left-click place, right-click remove, Hollow / Plus / Full presets).',
      'Random & Nametag Mobs: add numbered variants (<mob>2.png, <mob>3.png...) with spawn weights, Exact/Contains/Regex nametag triggers, biome filters, height ranges, and baby/adult toggles.',
      'Standalone Emissive Overlay (_e.png): paint glowing pixels directly over a dimmed base texture, auto-extract brightest pixels, auto-manage optifine/emissive.properties, and inspect glow in Pitch-Black 3D Preview.',
    ],
    keywords: ['ctm', 'connected', 'textures', 'continuity', 'optifine', 'etf', 'random mobs', 'nametag', 'properties', 'emissive', '_e.png', 'glow', '47', 'compact'],
  },
  {
    id: 'media-bin',
    title: 'Media Bin & Sub-Clipper',
    shortLabel: 'Media Bin',
    summary:
      'Clipchamp-style dockable staging bin for temporary images, audio, and video clips—never exported into your Minecraft resource pack.',
    points: [
      'Tabbed by default in the Left Dock alongside Asset Explorer (ASSET EXPLORER | MEDIA BIN) and draggable to Right, Bottom, or a floating window. Toggle via View → Panel: Media Bin.',
      'Switch between Project Bin (scoped to the open pack) and Global Bin (shared across all packs). Import via button, drag-and-drop from Windows Explorer, or Ctrl+V paste when focused.',
      'Zero bloat: Windows .exe stores lightweight disk path references (0 MB RAM, with Missing File · Relink detection if moved). Web mode uses an isolated IndexedDB store (packitup_media_bin) with a Clear button.',
      'Click any audio or video item to audition in the inline mini-player, drag [I] / [O] trim handles (or press I / O), save reusable Sub-Clips, or drag the slice directly into the Audio Studio timeline (videos auto-extract audio via Web Audio or FFmpeg).',
      'Drag Media Bin images directly onto Pixel Art Studio, Painting Studio, Title Screen Studio, Font & Emoji Studio, or onto any individual .png / .ogg row in Asset Explorer.',
    ],
    keywords: ['media bin', 'temp', 'temporary', 'staging', 'sub-clip', 'subclip', 'trim', 'in out', 'mark in', 'mark out', 'video', 'vid', 'sfx', 'drag', 'drop', 'relink', 'global bin', 'project bin', 'clipchamp'],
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
      'Multi-select with Ctrl+Click, Shift+Click, and Esc (clear) to unlock batch actions: Mark Completed, Ignore, Repair (Vanilla), Batch Values, Batch Clone From..., and Batch Audio Mixer (for 2+ .ogg files).',
      'Drag OS files onto any folder in Explorer for smart matching (replace/skip matched files, map unmatched files to an existing asset, or add as new with auto PNG/Ogg Vorbis conversion). Drag images directly onto the Pixel Canvas for 4-way import choices.',
      'Windows .exe: right-click any file to Open in Explorer (extracts a real copy if only in memory/vanilla) or Reload from Disk (Ctrl+R). Enable optional auto-detect watch in Preferences.',
    ],
    keywords: ['navigation', 'explorer', 'plain', 'tree', 'tag', 'pill', 'subject', 'grid', 'contact sheet', 'validation', 'issues', 'progress', 'status', 'wip', 'completed', 'batch clone', 'batch mixer', 'drag and drop', 'reload', 'disk sync', 'open in explorer', 'ctrl+r'],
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
      'Vanilla Minecraft: Java Edition does not natively support custom entity geometry in standard resource packs—custom mob shapes require OptiFine or Entity Model Features (EMF) .jem/.jpm files. You can still preview and edit mob textures, emissive overlays, and random/nametag mob variants inside PackItUp.',
    keywords: ['mob', 'entity', '3d', 'model', 'jem', 'optifine', 'emf', 'custom'],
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
  {
    id: 'smart-deep-merge',
    question: 'How does Smart JSON Deep-Merge work in Pack Merger?',
    answer:
      'Instead of discarding one pack’s lang/*.json, sounds.json, or texts/*.txt entirely during a conflict, Smart Deep-Merge combines non-overlapping translation keys, sound events, or splash lines from all competing packs. When the exact same key exists in both packs, the higher-priority (topmost) pack wins.',
    keywords: ['merge', 'deep-merge', 'json', 'lang', 'sounds.json', 'splashes', 'conflict', 'combine'],
  },
  {
    id: 'emissive-vs-pbr',
    question: 'What is the difference between standalone _e.png emissives and LabPBR _s.png emissives?',
    answer:
      'Standalone _e.png overlays (managed in Project → Extensions Studio with optifine/emissive.properties) make pixels glow in darkness for non-shader players using Continuity, ETF, or OptiFine. LabPBR _s.png maps (created in the PBR tab) store emissive glow inside the alpha channel strictly for Iris / OptiFine shader packs like BSL and Complementary.',
    keywords: ['emissive', '_e.png', '_s.png', 'labpbr', 'shader', 'continuity', 'etf', 'optifine', 'difference'],
  },
  {
    id: 'sound-not-loaded',
    question: 'Why does Minecraft say "sound not loaded" after I edit an .ogg file externally?',
    answer:
      'Minecraft: Java Edition only accepts Ogg Vorbis audio — renamed .mp3/.wav files or Ogg Opus files fail silently with "sound not loaded". Click Reload from Disk (Ctrl+R) in PackItUp; if the file is not valid Ogg Vorbis, an inline warning banner appears with a 1-click "Fix & Re-Encode to Ogg Vorbis" button. Custom .ogg files also need an entry in sounds.json.',
    keywords: ['sound not loaded', 'ogg', 'opus', 'vorbis', 'external', 'reload', 'repair', 'sounds.json'],
  },
  {
    id: 'upgrade-backup',
    question: 'Is Version Upgrading safe? Can it break or delete my custom shaders or OptiFine files?',
    answer:
      'Version Upgrader always runs a pre-flight dry-run checklist first and saves a backup .packitup archive by default before applying changes. Any file that cannot be safely auto-converted—such as custom core shaders, OptiFine/MCPatcher paths, or non-minecraft namespaces—is kept untouched and flagged as a warning in the Issues & Validation View.',
    keywords: ['upgrade', 'backup', 'safe', 'shader', 'optifine', 'delete', 'migration', 'port', 'undo'],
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
  { keys: ['M', 'W', 'V'], action: 'Marquee, Magic Wand, Move/Nudge tools', scope: 'Pixel Studio' },
  { keys: ['B', 'E', 'I', 'G'], action: 'Pencil, Eraser, Eyedropper, Flood Fill tools', scope: 'Pixel Studio' },
  { keys: ['R', 'D'], action: 'Color Replacer, Dodge & Burn (Shift darkens)', scope: 'Pixel Studio' },
  { keys: ['L', 'U', 'O'], action: 'Line, Rectangle, Ellipse shape tools', scope: 'Pixel Studio' },
  { keys: ['X'], action: 'Swap Primary & Secondary colors', scope: 'Pixel Studio' },
  { keys: ['T'], action: 'Toggle 3×3 Seamless Tile Preview', scope: 'Pixel Studio' },
  { keys: ['Arrow', 'Shift+Arrow'], action: 'Nudge layer or selection (1px / 4px)', scope: 'Pixel Studio' },
  { keys: ['Ctrl', 'A'], action: 'Select all pixels on canvas', scope: 'Pixel Studio' },
  { keys: ['Ctrl', 'Shift', 'I'], action: 'Invert active selection', scope: 'Pixel Studio' },
  { keys: ['Ctrl', 'D'], action: 'Deselect active selection', scope: 'Pixel Studio' },
  { keys: ['Ctrl', 'X'], action: 'Cut selection or layer', scope: 'Pixel Studio' },
  { keys: ['Ctrl', 'C'], action: 'Copy selection or layer', scope: 'Pixel Studio' },
  { keys: ['Ctrl', 'V'], action: 'Paste pixel layer or image from clipboard', scope: 'Pixel Studio' },
  { keys: ['Alt', 'Click'], action: 'Eyedropper sample pixel color', scope: 'Pixel Studio' },
  { keys: ['Space'], action: 'Hold to pan canvas viewport', scope: 'Pixel Studio' },
  { keys: ['Shift', 'Drag'], action: 'Fine precision rotary dial adjustment', scope: 'Pixel Studio' },
  { keys: ['Double-Click'], action: 'Reset rotary dial to default value', scope: 'Pixel Studio' },
  { keys: ['Space'], action: 'Play / Pause waveform preview', scope: 'Audio Splicer' },
  { keys: ['V', 'R'], action: 'Switch between Clip Move and Range Selection tools', scope: 'Audio Splicer' },
  { keys: ['S'], action: 'Split audio clip at playhead', scope: 'Audio Splicer' },
  { keys: ['J'], action: 'Join / Glue adjacent clips on track', scope: 'Audio Splicer' },
  { keys: ['Ctrl', 'X'], action: 'Cut selected clip', scope: 'Audio Splicer' },
  { keys: ['Ctrl', 'C'], action: 'Copy selected clip', scope: 'Audio Splicer' },
  { keys: ['Ctrl', 'V'], action: 'Paste clip at playhead', scope: 'Audio Splicer' },
  { keys: ['Ctrl', 'D'], action: 'Duplicate selected clip', scope: 'Audio Splicer' },
  { keys: ['Shift', 'Del'], action: 'Ripple delete selected clip', scope: 'Audio Splicer' },
  { keys: ['Shift', 'Drag'], action: 'Select quiet noise region on waveform', scope: 'Audio Splicer' },
  { keys: ['Ctrl', 'Z'], action: 'Undo audio splice or cleanup commit', scope: 'Audio Splicer' },
  { keys: ['Space'], action: 'Play / Pause selected clip in inline mini-player', scope: 'Media Bin' },
  { keys: ['I'], action: 'Mark In trim point at playhead', scope: 'Media Bin' },
  { keys: ['O'], action: 'Mark Out trim point at playhead', scope: 'Media Bin' },
  { keys: ['Ctrl', 'V'], action: 'Paste image/audio/video into focused Media Bin', scope: 'Media Bin' },
  { keys: ['Ctrl', 'Alt', '='], action: 'Zoom UI scale in (or Ctrl+= outside canvas)', scope: 'Global' },
  { keys: ['Ctrl', 'Alt', '-'], action: 'Zoom UI scale out (or Ctrl+- outside canvas)', scope: 'Global' },
  { keys: ['Ctrl', 'Alt', '0'], action: 'Reset UI scale to 100%', scope: 'Global' },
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
