# PackItUp

A desktop-style web studio for creating, editing, validating, and managing **Minecraft: Java Edition** resource packs entirely in the browser.

## Highlights
- **Real Asset Ingestion Only:** Load any local Minecraft `.jar` (e.g. `1.21.4.jar`) or existing resource pack (`.zip` or folder) directly into IndexedDB. Zero hardcoded, built-in, or fabricated Minecraft assets.
- **Dual-Browser File Adapter:** Chromium Direct Sync (`showDirectoryPicker`) writes straight into `resourcepacks/`; Firefox / Universal mode uses file inputs and `JSZip` downloads.
- **Delta `.packitup` Projects:** Saves `project.json` plus only modified/imported files in `edits/` for tiny portable project archives.
- **Dedicated Editors:**
  - Multi-layer Pixel Art editor, single/batch Color Grading, animated `.png.mcmeta` timeline, and on-demand Three.js 3D preview.
  - Clipchamp-style Audio waveform splicer with Web Audio DSP + client-side Ogg/Vorbis encoding via `wasm-media-encoders` and a `sounds.json` registry editor.
  - 3D Block/Item Model editor, Blockstate Variant Weight Mixer, side-by-side Language (`lang/*.json`) table, Splashes (`texts/*.txt`), visual `pack.mcmeta`, Biome Colormaps, and Custom Font glyph mapper.

## Development
```bash
npm install
npm run dev
```

## Build & Test
```bash
npx tsc --noEmit
npx vitest run
npm run build
```

## Credits
Developed by **bepsteak** — Built with Google Antigravity.

## License
MIT
