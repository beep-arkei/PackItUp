# PackItUp Roadmap

Planned future milestones beyond the current web studio release.

## 1. OptiFine & Entity Model Features (`.jem`) 3D Custom Mob Model Editor
- Parse and preview OptiFine / Entity Model Features (`.jem` and `.jpm`) entity geometry files.
- Interactive pivot-point, bone hierarchy, and UV box editor for custom mob variants.
- Export `.jem` / `.jpm` definitions and mapped entity textures directly into `assets/minecraft/optifine/cem/`.

## 2. Electron / Tauri Standalone Desktop (`.exe`) Packaging
- Package PackItUp as a native desktop executable using Tauri or Electron.
- Silent auto-detection of platform `.minecraft` paths (`%APPDATA%\.minecraft`, `~/.minecraft`, `~/Library/Application Support/minecraft`).
- Direct file watching and instant pack reload workflows without browser directory pickers.
