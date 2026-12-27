import React, { useEffect, useRef, useState } from 'react';
import { useProject } from '../../state/ProjectContext';
import {
  GITHUB_RELEASES_URL,
  GITHUB_REPO_URL,
  formatFileMb,
  useLatestRelease,
} from '../../core/useLatestRelease';
import { PackItUpLogo } from '../ui/PackItUpLogo';
import { PackItUpWordmark } from '../ui/PackItUpWordmark';
import { ToolButton } from '../ui/ToolButton';
import { PixelIcon } from '../ui/PixelIcon';
import { InteractiveStudioPreview } from './InteractiveStudioPreview';

const COMPARISON_ROWS: { label: string; web: string; desktop: string }[] = [
  { label: 'Install', web: 'Zero install — runs in browser', desktop: 'NSIS Installer or Portable .exe' },
  { label: '.minecraft & Sounds', web: 'Manual folder / .jar picker', desktop: 'Auto-detects %APPDATA%\\.minecraft & indexes' },
  { label: 'Version .jar Loading', web: 'In-memory file input', desktop: 'Instant native Node fs IPC scan' },
  { label: 'Live Reload (F3 + T)', web: 'Manual F3 + T after folder sync', desktop: 'Auto Win32 SendInput (GLFW30 verified)' },
  { label: 'Save & Export', web: 'JSZip download or Chromium FSA', desktop: 'Native dialogs + direct resourcepacks/' },
  { label: 'Auto-Updater', web: 'Always latest on reload', desktop: 'Discord-style updater (Installer & Portable)' },
];

const Reveal: React.FC<{ children: React.ReactNode; delay?: number; className?: string }> = ({
  children,
  delay = 0,
  className = '',
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisible(true);
          io.disconnect();
        }
      },
      { threshold: 0.08 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      data-visible={visible}
      className={`reveal-up ${className}`}
      style={{ transitionDelay: `${delay}ms` }}
    >
      {children}
    </div>
  );
};

export const WebLandingPage: React.FC = () => {
  const { navigateToApp, setActiveModal, openHelpCenter } = useProject();
  const { release, displayVersion, setupAsset, portableAsset } = useLatestRelease(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [spot, setSpot] = useState<{ x: number; y: number } | null>(null);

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
              <PackItUpLogo size={20} />
              <span>PackItUp</span>
            </a>

            <nav className="hidden md:flex items-center gap-5 text-xs text-[#a1a1aa]">
              <a href="#studios" className="hover:text-[#f4f4f5] transition-colors">
                Studios
              </a>
              <a href="#editors" className="hover:text-[#f4f4f5] transition-colors">
                Audio &amp; SFX
              </a>
              <a href="#power-tools" className="hover:text-[#f4f4f5] transition-colors">
                Power Tools
              </a>
              <a href="#compare" className="hover:text-[#f4f4f5] transition-colors">
                Web vs .exe
              </a>
              <button
                type="button"
                onClick={() => openHelpCenter('quick-start')}
                className="hover:text-[#f4f4f5] transition-colors cursor-pointer"
              >
                Help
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

        {mobileMenuOpen && (
          <div className="sm:hidden border-b border-[#2e2e33] bg-[#18181b] px-4 py-3 flex flex-col gap-2">
            <a href="#studios" onClick={() => setMobileMenuOpen(false)} className="text-xs py-1 text-[#a1a1aa]">
              Studios
            </a>
            <a href="#editors" onClick={() => setMobileMenuOpen(false)} className="text-xs py-1 text-[#a1a1aa]">
              Audio &amp; SFX
            </a>
            <a href="#power-tools" onClick={() => setMobileMenuOpen(false)} className="text-xs py-1 text-[#a1a1aa]">
              Power Tools
            </a>
            <a href="#compare" onClick={() => setMobileMenuOpen(false)} className="text-xs py-1 text-[#a1a1aa]">
              Web vs .exe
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
        {/* Hero with subtle radial cursor spotlight over pixel grid */}
        <section
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            setSpot({ x: e.clientX - rect.left, y: e.clientY - rect.top });
          }}
          onMouseLeave={() => setSpot(null)}
          className="relative w-full border-b border-[#2e2e33] bg-pixel-grid overflow-hidden"
        >
          {spot && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background: `radial-gradient(360px circle at ${spot.x}px ${spot.y}px, rgba(217, 155, 56, 0.08), transparent 70%)`,
              }}
            />
          )}

          <div className="relative max-w-[1200px] mx-auto px-4 sm:px-6 py-14 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-6 flex flex-col gap-5">
              {/* Finalized Logo + Stylized Wordmark Lockup */}
              <div className="flex items-center gap-4">
                <PackItUpLogo size={52} animated />
                <PackItUpWordmark size="lg" />
              </div>

              <h1 className="text-2xl sm:text-3xl font-semibold tracking-[-0.025em] leading-[1.15] text-[#f4f4f5]">
                Minecraft: Java Edition resource packs, built like a desktop studio.
              </h1>

              <p className="text-sm sm:text-[15px] text-[#a1a1aa] leading-relaxed max-w-[54ch]">
                Edit real local <span className="font-mono-tech text-[#f4f4f5]">.jar</span> assets with dockable panels, multi-layer pixel art, BandLab-style audio to Vorbis{' '}
                <span className="font-mono-tech text-[#f4f4f5]">.ogg</span>, live <span className="font-mono-tech text-[#f4f4f5]">F3+T</span> reload, and tiny delta{' '}
                <span className="font-mono-tech text-[#f4f4f5]">.packitup</span> saves.
              </p>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <ToolButton variant="primary" size="md" onClick={navigateToApp} className="h-9 px-5">
                  Launch in Browser
                </ToolButton>
                <ToolButton size="md" onClick={() => setActiveModal('windows-download')} className="h-9 px-4">
                  <PixelIcon name="download" size={16} />
                  <span>Download for Windows (.exe)</span>
                </ToolButton>
              </div>

              <div className="font-mono-tech text-[11px] text-[#71717a] flex flex-wrap items-center gap-3">
                <span>
                  {release
                    ? `${displayVersion || release.tag_name}${primaryExe ? ` · ${formatFileMb(primaryExe.size)}` : ''}`
                    : 'Windows 10/11 · Web (Chromium & Firefox)'}
                </span>
                <span>·</span>
                <span>Zero hardcoded vanilla assets</span>
              </div>
            </div>

            <div className="lg:col-span-6">
              <InteractiveStudioPreview />
            </div>
          </div>
        </section>

        {/* Core Editors */}
        <section id="editors" className="w-full border-b border-[#2e2e33] bg-[#141417]">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-14">
            <Reveal className="mb-8">
              <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#f4f4f5]">
                Core Studio Editors
              </h2>
              <p className="text-sm text-[#a1a1aa] mt-1">
                Full right-click context menus, customizable dockable panels, and real vanilla asset cloning.
              </p>
            </Reveal>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Reveal delay={0} className="p-5 bg-[#18181b] border border-[#2e2e33] rounded-[2px] flex flex-col gap-2">
                <h3 className="text-sm font-semibold text-[#f4f4f5]">Pro Pixel Art &amp; Dockable UI</h3>
                <p className="text-xs text-[#a1a1aa] leading-relaxed">
                  Multi-layer stack with Blend Modes, Alpha Lock, 3×3 Seamless Tile Preview, 1px Auto-Outline, Vanilla Onion-Skin, Pixelize importer, and draggable/floating dock panels.
                </p>
              </Reveal>
              <Reveal delay={70} className="p-5 bg-[#18181b] border border-[#2e2e33] rounded-[2px] flex flex-col gap-2">
                <h3 className="text-sm font-semibold text-[#f4f4f5]">BandLab Audio &amp; SFX Studio</h3>
                <p className="text-xs text-[#a1a1aa] leading-relaxed">
                  Reads hashed <span className="font-mono-tech">.minecraft/assets/indexes</span> sounds lazily. Multi-track timeline, mic recording with FFT noise cleanup, FX rack, MC Pitch Jitter, Split at Cursor, and true Ogg Vorbis encoding.
                </p>
              </Reveal>
              <Reveal delay={140} className="p-5 bg-[#18181b] border border-[#2e2e33] rounded-[2px] flex flex-col gap-2">
                <h3 className="text-sm font-semibold text-[#f4f4f5]">Universal Clone &amp; Delta Saves</h3>
                <p className="text-xs text-[#a1a1aa] leading-relaxed">
                  Clone any compatible texture, sound, model, or JSON file directly from another Minecraft asset. Save tiny portable <span className="font-mono-tech">.packitup</span> archives with full unsaved-change guards.
                </p>
              </Reveal>
            </div>
          </div>
        </section>

        {/* 4-Column Dedicated Visual Studios */}
        <section id="studios" className="w-full border-b border-[#2e2e33]">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-14">
            <Reveal className="mb-8">
              <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#f4f4f5]">
                Dedicated Visual Studios
              </h2>
              <p className="text-sm text-[#a1a1aa] mt-1">
                Purpose-built previewers so you never have to guess flat UV unwraps or nested JSON schemas.
              </p>
            </Reveal>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                {
                  title: 'Title Screen Studio',
                  desc: 'Live 3D skybox panorama, 1-click 360° equirectangular & wide-photo 6-face slicer, splash text, menu buttons, and Mojang loading screen preview.',
                },
                {
                  title: 'HUD & GUI Studio',
                  desc: 'Interactive 16:9 HUD simulator, 11 container screens with 18×18 slot safe zones, draggable 9-slice .mcmeta editor, and 1-Click Dark Mode GUI generator.',
                },
                {
                  title: 'Paintings & 3D Armor',
                  desc: 'Wall gallery grouped by exact block size (1×1–4×4) with aspect-locked Pixelize, plus on-demand 3D Armor/Trim/Elytra/Shield rig with 2D↔3D UV hover sync.',
                },
                {
                  title: 'Item Definitions (1.21.4+)',
                  desc: 'Visual rule builder for select, range_dispatch, condition, and composite schemas with live state simulation and auto-generated /give commands.',
                },
              ].map((card, i) => (
                <Reveal
                  key={card.title}
                  delay={i * 60}
                  className="p-5 bg-[#18181b] border border-[#2e2e33] rounded-[2px] flex flex-col gap-2"
                >
                  <h3 className="text-sm font-semibold text-[#f4f4f5]">{card.title}</h3>
                  <p className="text-xs text-[#a1a1aa] leading-relaxed">{card.desc}</p>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* 4-Column Power-User Utilities */}
        <section id="power-tools" className="w-full border-b border-[#2e2e33] bg-[#141417]">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-14">
            <Reveal className="mb-8">
              <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#f4f4f5]">
                Power-User Utilities
              </h2>
              <p className="text-sm text-[#a1a1aa] mt-1">
                Fast iteration, clean pack porting, and one-click procedural tweaks built for real workflows.
              </p>
            </Reveal>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                {
                  title: 'Push & Live Reload',
                  desc: 'Ctrl+Shift+P delta-syncs only modified files to an uncompressed folder and sends hardware F3+T scan codes in the Windows .exe.',
                },
                {
                  title: 'Pack Merger',
                  desc: 'Stack 2+ .zip, folder, or .packitup packs with category filters, visual diff inspector, audio auditioning, and Smart JSON Deep-Merge.',
                },
                {
                  title: 'Version Upgrader',
                  desc: 'Dry-run port from legacy packs up to 1.21.4+ / 26.x: renames, GUI sprite splitting, armor paths, and item overrides with automatic backups.',
                },
                {
                  title: 'Quick Tweaks',
                  desc: '14 Vanilla Tweaks–style procedural generators (Lower Fire, Shorter Swords, Clean Glass, Outlined Ores, Quieter Weather & Mobs) on real vanilla files.',
                },
              ].map((card, i) => (
                <Reveal
                  key={card.title}
                  delay={i * 60}
                  className="p-5 bg-[#18181b] border border-[#2e2e33] rounded-[2px] flex flex-col gap-2"
                >
                  <h3 className="text-sm font-semibold text-[#f4f4f5]">{card.title}</h3>
                  <p className="text-xs text-[#a1a1aa] leading-relaxed">{card.desc}</p>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* Web vs Windows .exe Comparison */}
        <section id="compare" className="w-full border-b border-[#2e2e33]">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-14">
            <Reveal className="mb-6">
              <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#f4f4f5]">
                Web Studio vs. Windows Desktop (.exe)
              </h2>
            </Reveal>

            <div className="border border-[#2e2e33] bg-[#18181b] overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#121214] border-b border-[#2e2e33] font-mono-tech text-[10px] uppercase text-[#71717a]">
                    <th className="py-2.5 px-4">Capability</th>
                    <th className="py-2.5 px-4">Web Studio</th>
                    <th className="py-2.5 px-4 text-[#d99b38]">Windows Desktop (.exe)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#222226]">
                  {COMPARISON_ROWS.map((r) => (
                    <tr key={r.label}>
                      <td className="py-2.5 px-4 font-medium text-[#f4f4f5]">{r.label}</td>
                      <td className="py-2.5 px-4 text-[#a1a1aa]">{r.web}</td>
                      <td className="py-2.5 px-4 text-[#f4f4f5]">{r.desktop}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* Footer */}
        <footer className="w-full bg-[#121214]">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <PackItUpLogo size={24} />
              <div>
                <div className="text-xs font-semibold text-[#f4f4f5]">PackItUp</div>
                <div className="font-mono-tech text-[10px] text-[#71717a]">
                  Developed by bepsteak
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs text-[#a1a1aa]">
              <button
                type="button"
                onClick={() => openHelpCenter('quick-start')}
                className="hover:text-[#f4f4f5] cursor-pointer"
              >
                Help Center
              </button>
              <button
                type="button"
                onClick={() => setActiveModal('roadmap')}
                className="hover:text-[#f4f4f5] cursor-pointer"
              >
                Roadmap
              </button>
              <button
                type="button"
                onClick={() => setActiveModal('credits')}
                className="hover:text-[#f4f4f5] cursor-pointer"
              >
                Credits
              </button>
              <a
                href={GITHUB_RELEASES_URL}
                target="_blank"
                rel="noreferrer"
                className="hover:text-[#f4f4f5]"
              >
                Releases
              </a>
              <a
                href={GITHUB_REPO_URL}
                target="_blank"
                rel="noreferrer"
                className="hover:text-[#f4f4f5]"
              >
                GitHub
              </a>
            </div>
          </div>
        </footer>
      </main>
    </div>
  );
};
