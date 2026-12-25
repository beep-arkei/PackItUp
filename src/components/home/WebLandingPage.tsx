import React, { useState } from 'react';
import { useProject } from '../../state/ProjectContext';
import {
  GITHUB_RELEASES_URL,
  GITHUB_REPO_URL,
  formatFileMb,
  useLatestRelease,
} from '../../core/useLatestRelease';
import { BrandEmblem } from '../ui/BrandEmblem';
import { ToolButton } from '../ui/ToolButton';
import { PixelIcon } from '../ui/PixelIcon';
import { MinecraftTextPreview } from '../ui/MinecraftTextPreview';
import { InteractiveStudioPreview } from './InteractiveStudioPreview';

const TAG_ORDER_DEMO = ['MediaType', 'Domain', 'Subject', 'Variant'];

const COMPARISON_ROWS: { label: string; web: string; desktop: string }[] = [
  { label: 'Install', web: 'Zero install — runs in browser', desktop: 'NSIS Installer or Portable .exe' },
  { label: '.minecraft Detection', web: 'Manual picker (Chromium / Firefox)', desktop: 'Auto-detects %APPDATA%\\.minecraft' },
  { label: 'Version .jar Loading', web: 'In-memory file input', desktop: 'Native Node fs IPC scan' },
  { label: 'Save .packitup Delta', web: 'Browser download', desktop: 'Native Windows Save / Open dialog' },
  { label: 'Export Resource Pack', web: '.zip or Chromium Direct Sync', desktop: 'Direct write to resourcepacks/' },
  { label: 'Offline Audio Encoding', web: 'WASM Ogg/Vorbis (no COOP/COEP)', desktop: 'WASM Ogg/Vorbis built in' },
];

export const WebLandingPage: React.FC = () => {
  const { navigateToApp, setActiveModal, openHelpCenter } = useProject();
  const { release, setupAsset, portableAsset } = useLatestRelease(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [tagDemo, setTagDemo] = useState(TAG_ORDER_DEMO);

  const cycleTags = () => {
    setTagDemo((prev) => [...prev.slice(1), prev[0]]);
  };

  const primaryExe = setupAsset ?? portableAsset;

  return (
    <div className="min-h-screen w-full bg-[#121214] text-[#f4f4f5] flex flex-col">
      {/* Sticky Top Nav */}
      <header className="sticky top-0 z-40 h-12 w-full bg-[#121214] border-b border-[#2e2e33]">
        <div className="max-w-[1200px] h-full mx-auto px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-6">
            <a
              href="#top"
              className="flex items-center gap-2 text-sm font-semibold tracking-tight text-[#f4f4f5]"
            >
              <BrandEmblem size={20} />
              <span>PackItUp</span>
            </a>

            <nav className="hidden md:flex items-center gap-5 text-xs text-[#a1a1aa]">
              <a href="#features" className="hover:text-[#f4f4f5] transition-colors">
                Features
              </a>
              <a href="#editors" className="hover:text-[#f4f4f5] transition-colors">
                Editors
              </a>
              <a href="#compare" className="hover:text-[#f4f4f5] transition-colors">
                Desktop vs Web
              </a>
              <a href="#roadmap" className="hover:text-[#f4f4f5] transition-colors">
                Roadmap
              </a>
              <button
                type="button"
                onClick={() => openHelpCenter('quick-start')}
                className="hover:text-[#f4f4f5] transition-colors cursor-pointer"
              >
                Help &amp; Guides
              </button>
              <a
                href={GITHUB_REPO_URL}
                target="_blank"
                rel="noreferrer"
                className="hover:text-[#f4f4f5] transition-colors inline-flex items-center gap-1"
              >
                GitHub
                <PixelIcon name="external" size={16} className="scale-75 text-[#71717a]" />
              </a>
            </nav>
          </div>

          <div className="hidden sm:flex items-center gap-2">
            <ToolButton size="md" onClick={() => setActiveModal('windows-download')}>
              <PixelIcon name="download" size={16} />
              Download .exe
            </ToolButton>
            <ToolButton variant="primary" size="md" onClick={navigateToApp}>
              Launch Web Studio
            </ToolButton>
          </div>

          <button
            type="button"
            aria-label="Toggle menu"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="sm:hidden h-8 w-8 flex items-center justify-center border border-[#2e2e33] bg-[#18181b] rounded-[2px] text-[#f4f4f5] cursor-pointer"
          >
            <PixelIcon name={mobileMenuOpen ? 'close' : 'menu'} size={16} />
          </button>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="sm:hidden border-b border-[#2e2e33] bg-[#18181b] px-4 py-3 flex flex-col gap-2">
            <a href="#features" onClick={() => setMobileMenuOpen(false)} className="text-xs py-1 text-[#a1a1aa]">
              Features
            </a>
            <a href="#editors" onClick={() => setMobileMenuOpen(false)} className="text-xs py-1 text-[#a1a1aa]">
              Editors
            </a>
            <a href="#compare" onClick={() => setMobileMenuOpen(false)} className="text-xs py-1 text-[#a1a1aa]">
              Desktop vs Web
            </a>
            <a href="#roadmap" onClick={() => setMobileMenuOpen(false)} className="text-xs py-1 text-[#a1a1aa]">
              Roadmap
            </a>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                openHelpCenter('quick-start');
              }}
              className="text-xs py-1 text-left text-[#a1a1aa] cursor-pointer"
            >
              Help &amp; Guides
            </button>
            <div className="pt-2 border-t border-[#2e2e33] flex flex-col gap-2">
              <ToolButton variant="primary" size="md" className="w-full" onClick={navigateToApp}>
                Launch Web Studio
              </ToolButton>
              <ToolButton size="md" className="w-full" onClick={() => setActiveModal('windows-download')}>
                <PixelIcon name="download" size={16} />
                Download Windows (.exe)
              </ToolButton>
            </div>
          </div>
        )}
      </header>

      <main id="top" className="flex-1">
        {/* Hero Section */}
        <section className="w-full border-b border-[#2e2e33] bg-pixel-grid">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-14 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-6 flex flex-col gap-5">
              <h1 className="text-3xl sm:text-4xl lg:text-[44px] font-semibold tracking-[-0.03em] leading-[1.08] text-[#f4f4f5]">
                Resource packs, built like a studio.
              </h1>

              <p className="text-sm sm:text-[15px] text-[#a1a1aa] leading-relaxed max-w-[54ch]">
                Create, edit, validate, and export Minecraft: Java Edition resource packs from real local{' '}
                <span className="font-mono-tech text-[#f4f4f5]">.jar</span> files. Pixel art layers, audio splicing to Vorbis{' '}
                <span className="font-mono-tech text-[#f4f4f5]">.ogg</span>, 3D model transforms, and delta{' '}
                <span className="font-mono-tech text-[#f4f4f5]">.packitup</span> saves in one docked workspace.
              </p>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <ToolButton
                  variant="primary"
                  size="md"
                  className="h-9 px-4"
                  onClick={navigateToApp}
                >
                  Launch in Browser
                </ToolButton>
                <ToolButton
                  size="md"
                  className="h-9 px-4"
                  onClick={() => setActiveModal('windows-download')}
                >
                  <PixelIcon name="download" size={16} />
                  <span>Download for Windows (.exe)</span>
                  {release && (
                    <span className="font-mono-tech text-[10px] text-[#a1a1aa] ml-1">
                      {release.tag_name}
                      {primaryExe ? ` · ${formatFileMb(primaryExe.size)}` : ''}
                    </span>
                  )}
                </ToolButton>
              </div>

              <div className="pt-3 border-t border-[#2e2e33] flex flex-wrap gap-x-5 gap-y-2 font-mono-tech text-[11px] text-[#71717a]">
                <span>MC 1.6.1 – 1.21.11+</span>
                <span>Delta .packitup</span>
                <span>Client-Side Vorbis WASM</span>
                <span>Zero Bundled Assets</span>
              </div>
            </div>

            <div className="lg:col-span-6">
              <InteractiveStudioPreview />
            </div>
          </div>
        </section>

        {/* Feature Breakdown Bento Grid */}
        <section id="features" className="w-full border-b border-[#2e2e33] bg-[#121214]">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-14 lg:py-16">
            <div className="mb-8 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#f4f4f5]">
                Core Studio Architecture
              </h2>
              <span className="font-mono-tech text-[11px] text-[#71717a]">
                No fabricated textures · Local IndexedDB cache
              </span>
            </div>

            <div id="editors" className="grid grid-cols-1 md:grid-cols-6 gap-3">
              {/* 1. Real .jar Extraction & Delta Saves */}
              <div className="md:col-span-3 p-5 bg-[#18181b] border border-[#2e2e33] rounded-[2px] flex flex-col gap-4">
                <div>
                  <h3 className="text-sm font-semibold text-[#f4f4f5]">
                    Real .jar Extraction & Delta .packitup Saves
                  </h3>
                  <p className="mt-1.5 text-xs text-[#a1a1aa] leading-relaxed">
                    Reads your local client <span className="font-mono-tech text-[#f4f4f5]">.jar</span> in memory, auto-detects{' '}
                    <span className="font-mono-tech text-[#f4f4f5]">pack_format</span> / <span className="font-mono-tech text-[#f4f4f5]">min_format</span>, and caches untouched vanilla assets in IndexedDB. Saved{' '}
                    <span className="font-mono-tech text-[#f4f4f5]">.packitup</span> archives store only your modified files.
                  </p>
                </div>
                <div className="mt-auto p-3 bg-[#0e0e10] border border-[#2e2e33] font-mono-tech text-[10px] flex flex-wrap items-center gap-2 text-[#a1a1aa]">
                  <span className="px-2 py-1 bg-[#18181b] border border-[#3f3f46] text-[#f4f4f5]">
                    1.21.4.jar
                  </span>
                  <span className="text-[#d99b38]">→</span>
                  <span className="px-2 py-1 bg-[#18181b] border border-[#2e2e33]">
                    IndexedDB Cache
                  </span>
                  <span className="text-[#d99b38]">+</span>
                  <span className="px-2 py-1 bg-[#222226] border border-[#d99b38]/60 text-[#d99b38]">
                    edits/ (.packitup)
                  </span>
                </div>
              </div>

              {/* 2. Multi-Layer Pixel Studio & 3D Preview */}
              <div className="md:col-span-3 p-5 bg-[#18181b] border border-[#2e2e33] rounded-[2px] flex flex-col gap-4">
                <div>
                  <h3 className="text-sm font-semibold text-[#f4f4f5]">
                    Multi-Layer Pixel Studio & On-Demand 3D Preview
                  </h3>
                  <p className="mt-1.5 text-xs text-[#a1a1aa] leading-relaxed">
                    Nearest-neighbor canvas up to <span className="font-mono-tech text-[#f4f4f5]">3200%</span> zoom with layers, X/Y mirror, 50-step undo/redo, batch color grading,{' '}
                    <span className="font-mono-tech text-[#f4f4f5]">.mcmeta</span> animation timelines, and collapsed-by-default Three.js preview.
                  </p>
                </div>
                <div className="mt-auto grid grid-cols-3 gap-2 font-mono-tech text-[10px]">
                  <div className="p-2 bg-[#0e0e10] border border-[#2e2e33]">
                    <div className="text-[#71717a]">LAYERS</div>
                    <div className="text-[#f4f4f5] mt-0.5">Opacity · Merge</div>
                  </div>
                  <div className="p-2 bg-[#0e0e10] border border-[#2e2e33]">
                    <div className="text-[#71717a]">GRADING</div>
                    <div className="text-[#d99b38] mt-0.5">Single · Batch</div>
                  </div>
                  <div className="p-2 bg-[#0e0e10] border border-[#2e2e33]">
                    <div className="text-[#71717a]">.MCMETA</div>
                    <div className="text-[#f4f4f5] mt-0.5">Ticks · FPS</div>
                  </div>
                </div>
              </div>

              {/* 3. Clipchamp-Style Audio Splicer */}
              <div className="md:col-span-2 p-5 bg-[#18181b] border border-[#2e2e33] rounded-[2px] flex flex-col gap-4">
                <div>
                  <h3 className="text-sm font-semibold text-[#f4f4f5]">
                    Audio Splicer & Auto-.ogg
                  </h3>
                  <p className="mt-1.5 text-xs text-[#a1a1aa] leading-relaxed">
                    Trim, split, fade, and dial speed/pitch/gain. Encodes real Vorbis{' '}
                    <span className="font-mono-tech text-[#f4f4f5]">.ogg</span> client-side via WASM—plus a searchable{' '}
                    <span className="font-mono-tech text-[#f4f4f5]">sounds.json</span> registry.
                  </p>
                </div>
                <div className="mt-auto p-2.5 bg-[#0e0e10] border border-[#2e2e33] flex items-end gap-1 h-12">
                  {[28, 45, 76, 62, 88, 54, 42, 70, 92, 65, 38, 58, 30, 18].map((v, i) => (
                    <span
                      key={i}
                      className="flex-1"
                      style={{
                        height: `${v}%`,
                        backgroundColor: i > 1 && i < 11 ? '#d99b38' : '#3f3f46',
                      }}
                    />
                  ))}
                </div>
              </div>

              {/* 4. Models, Blockstates & Smart Interpreters */}
              <div className="md:col-span-2 p-5 bg-[#18181b] border border-[#2e2e33] rounded-[2px] flex flex-col gap-4">
                <div>
                  <h3 className="text-sm font-semibold text-[#f4f4f5]">
                    3D Models & Smart Interpreters
                  </h3>
                  <p className="mt-1.5 text-xs text-[#a1a1aa] leading-relaxed">
                    No-code display transform sliders, blockstate weight mixer, biome colormap pins, font glyph mapping, and side-by-side{' '}
                    <span className="font-mono-tech text-[#f4f4f5]">lang/*.json</span> editing.
                  </p>
                </div>
                <div
                  className="mt-auto px-2.5 py-2 border-2"
                  style={{
                    backgroundColor: 'rgba(16, 0, 16, 0.94)',
                    borderColor: '#5000ff',
                    boxShadow: 'inset 0 0 0 1px #28007f',
                  }}
                >
                  <MinecraftTextPreview text={'§6§lTooltip §r§7Preview'} className="text-[11px]" />
                </div>
              </div>

              {/* 5. 6 Navigation Views & Progress Tracking */}
              <div className="md:col-span-2 p-5 bg-[#18181b] border border-[#2e2e33] rounded-[2px] flex flex-col gap-4">
                <div>
                  <h3 className="text-sm font-semibold text-[#f4f4f5]">
                    6 Views & Progress Tracking
                  </h3>
                  <p className="mt-1.5 text-xs text-[#a1a1aa] leading-relaxed">
                    Switch between Explorer, Plain, Dynamic Tag Tree, Subject Grouping, Contact Sheet, and Validation issues with 4-state status bars.
                  </p>
                </div>
                <div className="mt-auto flex flex-col gap-2">
                  <div className="flex flex-wrap gap-1">
                    {tagDemo.map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={cycleTags}
                        title="Click to rotate tag hierarchy"
                        className="px-1.5 h-5 font-mono-tech text-[9px] bg-[#222226] border border-[#3f3f46] hover:border-[#d99b38] text-[#f4f4f5] cursor-pointer"
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                  <div className="h-2 w-full bg-[#0e0e10] border border-[#2e2e33] flex overflow-hidden">
                    <span className="h-full bg-[#3ea66b]" style={{ width: '48%' }} />
                    <span className="h-full bg-[#d99b38]" style={{ width: '22%' }} />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Web vs Desktop Comparison */}
        <section id="compare" className="w-full border-b border-[#2e2e33] bg-[#18181b]">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-14 lg:py-16">
            <div className="mb-6">
              <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#f4f4f5]">
                Web Studio vs. Windows Desktop (.exe)
              </h2>
            </div>

            <div className="border border-[#2e2e33] bg-[#121214] overflow-x-auto">
              <table className="w-full min-w-[560px] border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#2e2e33] bg-[#18181b] text-left">
                    <th className="p-3 font-medium text-[#71717a] w-[26%]">Capability</th>
                    <th className="p-3 font-semibold text-[#f4f4f5] w-[37%]">Web Studio (Browser)</th>
                    <th className="p-3 font-semibold text-[#d99b38] w-[37%]">Windows Desktop (.exe)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2e2e33]">
                  {COMPARISON_ROWS.map((row) => (
                    <tr key={row.label}>
                      <td className="p-3 font-mono-tech text-[11px] text-[#a1a1aa]">{row.label}</td>
                      <td className="p-3 text-[#d4d4d8]">{row.web}</td>
                      <td className="p-3 text-[#f4f4f5]">{row.desktop}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-5 flex flex-wrap gap-2.5">
              <ToolButton variant="primary" size="md" onClick={navigateToApp}>
                Launch Web Studio
              </ToolButton>
              <ToolButton size="md" onClick={() => setActiveModal('windows-download')}>
                <PixelIcon name="download" size={16} />
                Download Windows (.exe)
              </ToolButton>
            </div>
          </div>
        </section>

        {/* Roadmap Section */}
        <section id="roadmap" className="w-full bg-[#121214]">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-14">
            <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#f4f4f5] mb-6">
              Roadmap
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="p-4 bg-[#18181b] border border-[#2e2e33] rounded-[2px]">
                <div className="flex items-center justify-between">
                  <span className="font-mono-tech text-[10px] text-[#d99b38]">MILESTONE 01</span>
                  <span className="font-mono-tech text-[9px] px-1.5 py-0.5 border border-[#3f3f46] text-[#a1a1aa]">
                    PLANNED
                  </span>
                </div>
                <div className="text-sm font-semibold text-[#f4f4f5] mt-1.5">
                  OptiFine & EMF (.jem) 3D Custom Mob Model Editor
                </div>
                <p className="text-xs text-[#a1a1aa] mt-1 leading-relaxed">
                  Bone hierarchies, pivot points, UV boxes, and direct export to{' '}
                  <span className="font-mono-tech">assets/minecraft/optifine/cem/</span>.
                </p>
              </div>

              <div className="p-4 bg-[#18181b] border border-[#3ea66b]/50 rounded-[2px]">
                <div className="flex items-center justify-between">
                  <span className="font-mono-tech text-[10px] text-[#3ea66b]">MILESTONE 02</span>
                  <span className="font-mono-tech text-[9px] px-1.5 py-0.5 bg-[#3ea66b]/15 border border-[#3ea66b]/40 text-[#3ea66b]">
                    SHIPPED
                  </span>
                </div>
                <div className="text-sm font-semibold text-[#f4f4f5] mt-1.5">
                  Electron Standalone Windows Desktop (.exe)
                </div>
                <p className="text-xs text-[#a1a1aa] mt-1 leading-relaxed">
                  NSIS installer & portable builds with auto-detected{' '}
                  <span className="font-mono-tech">%APPDATA%\.minecraft</span> and direct{' '}
                  <span className="font-mono-tech">resourcepacks/</span> export.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-[#2e2e33] bg-[#0e0e10]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#71717a]">
          <div className="flex items-center gap-2.5">
            <BrandEmblem size={16} />
            <span className="text-[#a1a1aa]">PackItUp</span>
            <span>·</span>
            <span>Developed by bepsteak</span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <a href={GITHUB_REPO_URL} target="_blank" rel="noreferrer" className="hover:text-[#f4f4f5]">
              GitHub
            </a>
            <a href={GITHUB_RELEASES_URL} target="_blank" rel="noreferrer" className="hover:text-[#f4f4f5]">
              Releases
            </a>
            <button type="button" onClick={() => openHelpCenter('quick-start')} className="hover:text-[#f4f4f5] cursor-pointer">
              Help &amp; Guides
            </button>
            <button type="button" onClick={() => openHelpCenter('shortcuts')} className="hover:text-[#f4f4f5] cursor-pointer">
              Shortcuts
            </button>
            <button type="button" onClick={() => setActiveModal('credits')} className="hover:text-[#f4f4f5] cursor-pointer">
              Credits
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
