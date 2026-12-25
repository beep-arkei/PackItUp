# PackItUp Roadmap

Planned and completed milestones for PackItUp.

## 1. OptiFine & Entity Model Features (`.jem`) 3D Custom Mob Model Editor
- [ ] Parse and preview OptiFine / Entity Model Features (`.jem` and `.jpm`) entity geometry files.
- [ ] Interactive pivot-point, bone hierarchy, and UV box editor for custom mob variants.
- [ ] Export `.jem` / `.jpm` definitions and mapped entity textures directly into `assets/minecraft/optifine/cem/`.

## 2. Electron / Tauri Standalone Desktop (`.exe`) Packaging — Completed
- [x] Package PackItUp as a standalone Windows desktop app via Electron (`PackItUp-Setup.exe` NSIS installer + `PackItUp-Portable.exe`).
- [x] Auto-detect `%APPDATA%\.minecraft` (plus custom launcher directory browsing).
- [x] Scan `versions/*/*.jar` natively over IPC with zero browser picker friction.
- [x] Native Windows Open/Save dialogs for `.packitup` delta projects and direct export to `resourcepacks/`.
