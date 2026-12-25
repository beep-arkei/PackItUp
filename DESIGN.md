# PackItUp Design System

## Direction
Operate-mode desktop game-dev studio (**Blockbench**, **Aseprite**, **Modrinth** register) with subtle Minecraft nods strictly inside live previews and crisp 1px inset bevels on active tool buttons. Full-bleed docked chrome (`h-screen w-screen overflow-hidden`), sharp `2px–4px` corners, zero drop shadows, zero gradients, zero neon glows, zero `backdrop-blur`, zero decorative icons beside headings.

## Themes & Color Tokens
Defined as CSS custom properties in [src/index.css](file:///c:/Users/ryank/Documents/Antigrav%20Workspaces/PackItUp/src/index.css) via `data-theme`:

| Token | Midnight Studio (Default) | Obsidian Slate | Creeper Moss Dark | High-Contrast Light |
|---|---|---|---|---|
| `--bg-app` | `#121214` | `#0f1115` | `#101411` | `#e7e7ea` |
| `--bg-panel` | `#18181b` | `#151921` | `#161c18` | `#f4f4f6` |
| `--bg-elevated` | `#222226` | `#1e2430` | `#202822` | `#ffffff` |
| `--bg-canvas` | `#0e0e10` | `#0a0c10` | `#0b0e0c` | `#d9d9de` |
| `--border` | `#2e2e33` | `#2a3242` | `#2d3830` | `#c5c5cc` |
| `--accent` | `#d99b38` (Glowstone Amber) | `#5b9bd5` | `#4ca96e` | `#b36b00` |

Semantic status tokens: `--status-vanilla`, `--status-wip`, `--status-completed`, `--status-ignored`.

Users can select any of the four themes or override `--accent` with a custom hex color in **Preferences**.

## Typography
- **UI:** `Inter` / `Geist` (`13px` base, `11px–12px` high-density controls, uppercase `11px` hairline inspector labels).
- **Technical Data:** `JetBrains Mono` (`tabular-nums`) for paths, versions, `pack_format`, resolutions, coordinates, and numeric inputs.
- **Minecraft Previews Only:** `Silkscreen` pixel font reserved strictly for live tooltips, Resource Pack menu row MOTD, chat glyph preview, and tilted yellow splash text.

## Iconography
Centralized `<PixelIcon />` component ([PixelIcon.tsx](file:///c:/Users/ryank/Documents/Antigrav%20Workspaces/PackItUp/src/components/ui/PixelIcon.tsx)) rendering crisp 16×16 integer `<rect shapeRendering="crispEdges">` glyphs at `16px`/`20px` inside buttons, toolbars, and file trees only — never beside headings or modal titles.

## Tactile Controls & Motion
- **Hardware `<RotaryDial />`:** Vertical drag, scroll-wheel scrub, `Shift`+drag fine mode, double-click reset, animated SVG arc track/fill, paired inline `font-mono` numeric input. Used for Hue Rotation, Audio Speed/Pitch/Gain, and 3D Light Angle.
- **Mechanical Buttons:** 1px press depress + subtle 1px inset highlight bevel (`btn-bevel`) on primary/active tool buttons.
- **Timing:** `80ms–150ms` transitions; respects `prefers-reduced-motion`.
- **Chrome:** Slim `6px` dark scrollbars, `28px` top menu bar, `24px` bottom status bar, continuous `#0e0e10` canvas viewport.
