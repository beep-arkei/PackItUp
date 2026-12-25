# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

React 19 + TypeScript + Vite + Tailwind CSS v4, `jszip`, `three`, `wasm-media-encoders`, `pixelarticons`, native IndexedDB wrapper, Vitest. Dual-browser file access via Chromium File System Access API (`showDirectoryPicker`) and universal `<input type="file">` + JSZip download fallback.

## Users

Beginners and intermediate Minecraft: Java Edition creators who want to author, edit, organize, and export custom resource packs without fighting scattered image editors, audio converters, raw JSON schemas, or `.minecraft` folder paths.

## Product Purpose

PackItUp is a desktop-style web studio for creating, editing, validating, and managing Minecraft: Java Edition resource packs end to end—covering textures, animated `.png.mcmeta` strips, audio (`.ogg` Vorbis), `sounds.json`, 3D block/item models, blockstates, language files, splashes, `pack.mcmeta`, biome colormaps, and custom fonts.

## Positioning

Combines dedicated pixel-art, color-grading, waveform-splicing, and 3D preview studios with real local `.jar` asset ingestion, delta `.packitup` project saves (`project.json` + modified files only), 4-state per-asset progress tracking, and dual-browser `.minecraft/resourcepacks` sync—with zero hardcoded or fabricated Minecraft assets.

## Operating Context

Runs directly in modern Chromium and Firefox browsers as a full-bleed desktop-style studio. Reads real local Minecraft client `.jar` files (e.g., `1.21.4.jar`) or existing resource packs directly into browser memory and IndexedDB. Exports Minecraft-ready `.zip` packs or writes directly to `resourcepacks/` in Chromium Direct Sync mode.

## Capabilities and Constraints

- Zero hardcoded, built-in, base64, canvas-drawn, or procedurally generated textures, sounds, models, or demo packs anywhere in the codebase—not even as fallbacks or placeholders.
- Empty or missing assets always render an explicit empty state with direct load actions.
- Delta `.packitup` (`.zip`) project archives contain `project.json` plus only modified/imported files inside `edits/`.
- Audio edits and imports render client-side through `OfflineAudioContext` and `wasm-media-encoders` (Ogg/Vorbis) with no COOP/COEP headers required so the app deploys cleanly on static hosts.
- Supports legacy `pack_format` and modern `min_format`/`max_format` schemas in `version.json` and `pack.mcmeta`.
- Credits attribution: "Developed by bepsteak — Built with Google Antigravity" plus open-source library attributions.
- Planned roadmap milestones tracked in `ROADMAP.md` and in-app Roadmap modal (OptiFine/EMF `.jem` 3D custom mob editor; Electron/Tauri standalone `.exe` packaging).

## Brand Commitments

- Name: PackItUp
- Tone: Concise, practical, desktop-tool clarity; no promotional fluff or filler micro-copy.
- Attribution: Developed by bepsteak — Built with Google Antigravity.

## Evidence on Hand

No Minecraft assets are bundled or committed in this repository. All real textures, sounds, models, and language strings come strictly from user-selected local `.jar` files, `.packitup` archives, or resource packs.

## Product Principles

1. Real assets only—never fabricate, synthesize, or substitute missing Minecraft files.
2. Fast, docked studio workflow—keep navigation, editing, and validation visible without buried pages.
3. Non-destructive and delta-first—vanilla assets remain untouched in IndexedDB while edits stay portable and revertible.
4. Beginner-accessible without sacrificing power—visual editors paired with exact numeric readouts and raw JSON views.
5. Deployable everywhere—static client-side architecture compatible with both Chromium and Firefox.

## Accessibility & Inclusion

Keyboard-accessible controls, visible focus indicators, `prefers-reduced-motion` compliance, high-contrast light theme option in Preferences, and color-plus-label/dot status indicators (never color alone).
