import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useProject } from '../../state/ProjectContext';
import {
  EDITOR_MINI_GUIDES,
  HELP_FAQS,
  HELP_SHORTCUTS,
  searchHelpItems,
  type EditorMiniGuide,
  type HelpSectionId,
  type ShortcutScope,
} from '../../core/helpData';
import { KeyCap, LiveReloadInfographicContent } from './LiveReloadInfographicContent';
import { ToolButton } from '../ui/ToolButton';
import { PixelIcon, type PixelIconName } from '../ui/PixelIcon';

const SIDEBAR_SECTIONS: { id: HelpSectionId; label: string; icon: PixelIconName }[] = [
  { id: 'quick-start', label: 'Quick Start', icon: 'home' },
  { id: 'editors', label: 'Editor Guides', icon: 'layers' },
  { id: 'live-reload', label: 'Live Reload', icon: 'refresh' },
  { id: 'faqs', label: 'FAQs', icon: 'info' },
  { id: 'shortcuts', label: 'Shortcuts', icon: 'code' },
];

const EditorSchematic: React.FC<{ id: EditorMiniGuide['id'] }> = ({ id }) => {
  if (id === 'pixel') {
    return (
      <svg viewBox="0 0 360 74" className="w-full h-[74px]" aria-hidden="true">
        <rect x="6" y="8" width="90" height="58" fill="#18181b" stroke="#2e2e33" />
        <rect x="20" y="18" width="20" height="20" fill="#222226" stroke="#3f3f46" />
        <rect x="40" y="18" width="20" height="20" fill="#d99b38" fillOpacity="0.6" stroke="#d99b38" />
        <rect x="20" y="38" width="20" height="20" fill="#d99b38" fillOpacity="0.25" stroke="#3f3f46" />
        <rect x="40" y="38" width="20" height="20" fill="#222226" stroke="#3f3f46" />
        <line x1="40" y1="14" x2="40" y2="62" stroke="#539bf5" strokeDasharray="3 2" />
        <text x="77" y="40" textAnchor="middle" fill="#71717a" fontSize="7" fontFamily="monospace">X/Y</text>
        <rect x="110" y="8" width="112" height="58" fill="#18181b" stroke="#2e2e33" />
        <rect x="118" y="16" width="96" height="10" fill="#222226" stroke="#d99b38" />
        <rect x="118" y="30" width="96" height="10" fill="#121214" stroke="#3f3f46" />
        <rect x="118" y="44" width="96" height="10" fill="#121214" stroke="#2e2e33" />
        <text x="166" y="23" textAnchor="middle" fill="#f4f4f5" fontSize="6.5" fontFamily="monospace">LAYER 2 (80%)</text>
        <text x="166" y="37" textAnchor="middle" fill="#a1a1aa" fontSize="6.5" fontFamily="monospace">BASE LAYER</text>
        <text x="166" y="51" textAnchor="middle" fill="#71717a" fontSize="6.5" fontFamily="monospace">PIXELIZED</text>
        <rect x="236" y="8" width="118" height="58" fill="#18181b" stroke="#3ea66b" strokeOpacity="0.6" />
        <text x="295" y="28" textAnchor="middle" fill="#3ea66b" fontSize="8" fontFamily="monospace">ALPHA CUTOFF</text>
        <text x="295" y="41" textAnchor="middle" fill="#f4f4f5" fontSize="7" fontFamily="monospace">0%  |  100%</text>
        <text x="295" y="53" textAnchor="middle" fill="#71717a" fontSize="6.5" fontFamily="monospace">NO BLURRY HALOS</text>
      </svg>
    );
  }
  if (id === 'audio') {
    return (
      <svg viewBox="0 0 360 74" className="w-full h-[74px]" aria-hidden="true">
        <rect x="6" y="8" width="190" height="58" fill="#18181b" stroke="#2e2e33" />
        {[12, 22, 34, 42, 30, 18, 8, 8, 28, 46, 40, 26, 16, 8, 36, 44, 24, 14].map((h, i) => (
          <rect
            key={i}
            x={16 + i * 9.5}
            y={37 - h / 2}
            width={5}
            height={h}
            fill={i >= 6 && i <= 7 ? '#539bf5' : '#d99b38'}
          />
        ))}
        <rect x="70" y="10" width="22" height="54" fill="#539bf5" fillOpacity="0.18" stroke="#539bf5" />
        <rect x="208" y="8" width="146" height="58" fill="#18181b" stroke="#2e2e33" />
        <text x="281" y="24" textAnchor="middle" fill="#f4f4f5" fontSize="7.5" fontFamily="monospace">STFT + GATE + HPF</text>
        <text x="281" y="38" textAnchor="middle" fill="#d99b38" fontSize="7" fontFamily="monospace">A/B BYPASS PREVIEW</text>
        <text x="281" y="52" textAnchor="middle" fill="#3ea66b" fontSize="7.5" fontFamily="monospace">→ VORBIS .OGG WASM</text>
      </svg>
    );
  }
  if (id === 'models') {
    return (
      <svg viewBox="0 0 360 74" className="w-full h-[74px]" aria-hidden="true">
        <rect x="6" y="8" width="106" height="58" fill="#18181b" stroke="#2e2e33" />
        <polygon points="59,18 82,30 82,50 59,62 36,50 36,30" fill="none" stroke="#d99b38" strokeWidth="1.5" />
        <line x1="59" y1="38" x2="59" y2="62" stroke="#d99b38" strokeWidth="1" />
        <line x1="36" y1="30" x2="59" y2="38" stroke="#d99b38" strokeWidth="1" />
        <line x1="82" y1="30" x2="59" y2="38" stroke="#d99b38" strokeWidth="1" />
        <rect x="126" y="8" width="112" height="58" fill="#100010" stroke="#5000ff" strokeWidth="2" />
        <text x="182" y="32" textAnchor="middle" fill="#ffaa00" fontSize="8" fontFamily="monospace">§6§lDiamond</text>
        <text x="182" y="47" textAnchor="middle" fill="#aaaaaa" fontSize="7" fontFamily="monospace">§7Tooltip Preview</text>
        <rect x="252" y="8" width="102" height="58" fill="#18181b" stroke="#2e2e33" />
        <polygon points="268,56 338,56 338,16" fill="#3ea66b" fillOpacity="0.28" stroke="#3ea66b" />
        <circle cx="308" cy="40" r="3" fill="#d99b38" />
        <text x="276" y="26" fill="#71717a" fontSize="6.5" fontFamily="monospace">BIOME PIN</text>
      </svg>
    );
  }
  if (id === 'items') {
    return (
      <svg viewBox="0 0 360 74" className="w-full h-[74px]" aria-hidden="true">
        <rect x="6" y="8" width="118" height="58" fill="#18181b" stroke="#2e2e33" />
        <text x="65" y="25" textAnchor="middle" fill="#d99b38" fontSize="7.5" fontFamily="monospace">SELECT / RANGE</text>
        <text x="65" y="39" textAnchor="middle" fill="#a1a1aa" fontSize="6.5" fontFamily="monospace">when: "frostblade"</text>
        <text x="65" y="53" textAnchor="middle" fill="#3ea66b" fontSize="6.5" fontFamily="monospace">→ ACTIVE MODEL</text>
        <rect x="136" y="8" width="106" height="58" fill="#18181b" stroke="#3ea66b" strokeOpacity="0.7" />
        <text x="189" y="28" textAnchor="middle" fill="#f4f4f5" fontSize="7" fontFamily="monospace">SIMULATE STATE</text>
        <text x="189" y="42" textAnchor="middle" fill="#a1a1aa" fontSize="6.5" fontFamily="monospace">CMD · DMG · USING</text>
        <text x="189" y="55" textAnchor="middle" fill="#3ea66b" fontSize="6.5" fontFamily="monospace">LIVE 3D PREVIEW</text>
        <rect x="254" y="8" width="100" height="58" fill="#18181b" stroke="#2e2e33" />
        <text x="304" y="30" textAnchor="middle" fill="#d99b38" fontSize="7.5" fontFamily="monospace">/give @p ...</text>
        <text x="304" y="46" textAnchor="middle" fill="#71717a" fontSize="6.5" fontFamily="monospace">AUTO-GENERATED</text>
      </svg>
    );
  }
  if (id === 'hud-gui') {
    return (
      <svg viewBox="0 0 360 74" className="w-full h-[74px]" aria-hidden="true">
        <rect x="6" y="8" width="118" height="58" fill="#18181b" stroke="#2e2e33" />
        <rect x="20" y="18" width="90" height="6" fill="#222226" stroke="#7b00ec" />
        <rect x="20" y="18" width="58" height="6" fill="#7b00ec" />
        <rect x="20" y="34" width="90" height="4" fill="#3ea66b" fillOpacity="0.6" />
        <rect x="20" y="44" width="90" height="14" fill="#121214" stroke="#52525b" />
        <rect x="30" y="43" width="12" height="16" fill="none" stroke="#d99b38" strokeWidth="1.5" />
        <text x="65" y="65" textAnchor="middle" fill="#71717a" fontSize="5.8" fontFamily="monospace">LIVE HUD SIMULATOR</text>
        <rect x="136" y="8" width="106" height="58" fill="#18181b" stroke="#2e2e33" />
        <rect x="150" y="16" width="78" height="36" fill="#121214" stroke="#52525b" />
        <line x1="164" y1="16" x2="164" y2="52" stroke="#d99b38" strokeDasharray="2,2" />
        <line x1="214" y1="16" x2="214" y2="52" stroke="#d99b38" strokeDasharray="2,2" />
        <line x1="150" y1="26" x2="228" y2="26" stroke="#539bf5" strokeDasharray="2,2" />
        <line x1="150" y1="42" x2="228" y2="42" stroke="#539bf5" strokeDasharray="2,2" />
        <text x="189" y="62" textAnchor="middle" fill="#a1a1aa" fontSize="6" fontFamily="monospace">18×18 SLOTS &amp; 9-SLICE</text>
        <rect x="254" y="8" width="100" height="58" fill="#18181b" stroke="#2e2e33" />
        <rect x="266" y="20" width="32" height="28" fill="#c6c6c6" stroke="#555555" />
        <rect x="310" y="20" width="32" height="28" fill="#1c1c20" stroke="#3f3f46" />
        <text x="304" y="37" textAnchor="middle" fill="#d99b38" fontSize="9" fontFamily="monospace">→</text>
        <text x="304" y="60" textAnchor="middle" fill="#3ea66b" fontSize="6" fontFamily="monospace">DARK MODE GUI</text>
      </svg>
    );
  }
  if (id === 'paintings-equipment') {
    return (
      <svg viewBox="0 0 360 74" className="w-full h-[74px]" aria-hidden="true">
        <rect x="6" y="8" width="166" height="58" fill="#18181b" stroke="#2e2e33" />
        <rect x="20" y="16" width="54" height="36" fill="#1e1a16" stroke="#3f362c" strokeWidth="2" />
        <rect x="24" y="20" width="46" height="28" fill="#222226" stroke="#d99b38" strokeDasharray="2,2" />
        <text x="47" y="37" textAnchor="middle" fill="#d99b38" fontSize="7" fontFamily="monospace">4×3</text>
        <text x="122" y="28" textAnchor="middle" fill="#f4f4f5" fontSize="7" fontFamily="monospace">WALL GALLERY</text>
        <text x="122" y="42" textAnchor="middle" fill="#3ea66b" fontSize="6" fontFamily="monospace">LOCKED PIXELIZE</text>
        <text x="122" y="54" textAnchor="middle" fill="#71717a" fontSize="5.8" fontFamily="monospace">16PX / BLOCK</text>
        <rect x="184" y="8" width="170" height="58" fill="#18181b" stroke="#2e2e33" />
        <rect x="216" y="16" width="16" height="14" fill="#27272a" stroke="#d99b38" />
        <rect x="216" y="30" width="16" height="18" fill="#27272a" stroke="#539bf5" />
        <rect x="208" y="30" width="8" height="18" fill="#27272a" stroke="#52525b" />
        <rect x="232" y="30" width="8" height="18" fill="#27272a" stroke="#52525b" />
        <rect x="216" y="48" width="7" height="12" fill="#27272a" stroke="#52525b" />
        <rect x="225" y="48" width="7" height="12" fill="#27272a" stroke="#52525b" />
        <text x="298" y="28" textAnchor="middle" fill="#f4f4f5" fontSize="7" fontFamily="monospace">ARMOR · ELYTRA</text>
        <text x="298" y="42" textAnchor="middle" fill="#d99b38" fontSize="6" fontFamily="monospace">2D ↔ 3D UV SYNC</text>
        <text x="298" y="54" textAnchor="middle" fill="#71717a" fontSize="5.8" fontFamily="monospace">TRIMS &amp; SHIELD</text>
      </svg>
    );
  }
  if (id === 'pack-tools') {
    return (
      <svg viewBox="0 0 360 74" className="w-full h-[74px]" aria-hidden="true">
        <rect x="6" y="8" width="166" height="58" fill="#18181b" stroke="#2e2e33" />
        <rect x="18" y="18" width="44" height="14" fill="#222226" stroke="#d99b38" />
        <text x="40" y="28" textAnchor="middle" fill="#f4f4f5" fontSize="6" fontFamily="monospace">PACK #1</text>
        <rect x="18" y="38" width="44" height="14" fill="#222226" stroke="#539bf5" />
        <text x="40" y="48" textAnchor="middle" fill="#a1a1aa" fontSize="6" fontFamily="monospace">PACK #2</text>
        <text x="74" y="38" textAnchor="middle" fill="#d99b38" fontSize="10" fontFamily="monospace">→</text>
        <rect x="86" y="22" width="74" height="30" fill="#121214" stroke="#3ea66b" />
        <text x="123" y="35" textAnchor="middle" fill="#3ea66b" fontSize="6" fontFamily="monospace">DEEP-MERGE</text>
        <text x="123" y="45" textAnchor="middle" fill="#a1a1aa" fontSize="5.5" fontFamily="monospace">DIFF RESOLVER</text>
        <rect x="184" y="8" width="170" height="58" fill="#18181b" stroke="#2e2e33" />
        <text x="269" y="26" textAnchor="middle" fill="#a1a1aa" fontSize="6.5" fontFamily="monospace">FMT 3 / 15 / 34 → 46+</text>
        <text x="269" y="40" textAnchor="middle" fill="#d99b38" fontSize="6.5" fontFamily="monospace">DRY-RUN CHECKLIST</text>
        <text x="269" y="54" textAnchor="middle" fill="#3ea66b" fontSize="5.8" fontFamily="monospace">BACKUP .PACKITUP FIRST</text>
      </svg>
    );
  }
  if (id === 'quick-tweaks') {
    return (
      <svg viewBox="0 0 360 74" className="w-full h-[74px]" aria-hidden="true">
        <rect x="6" y="8" width="118" height="58" fill="#18181b" stroke="#2e2e33" />
        <text x="65" y="26" textAnchor="middle" fill="#d99b38" fontSize="7" fontFamily="monospace">PVP &amp; VISUAL</text>
        <text x="65" y="40" textAnchor="middle" fill="#a1a1aa" fontSize="6" fontFamily="monospace">FIRE · SWORDS · GLASS</text>
        <text x="65" y="53" textAnchor="middle" fill="#71717a" fontSize="5.8" fontFamily="monospace">ORES · PUMPKIN · SHIELD</text>
        <rect x="136" y="8" width="106" height="58" fill="#18181b" stroke="#2e2e33" />
        <text x="189" y="26" textAnchor="middle" fill="#539bf5" fontSize="7" fontFamily="monospace">AUDIO COMFORT</text>
        <text x="189" y="40" textAnchor="middle" fill="#a1a1aa" fontSize="6" fontFamily="monospace">-dB OGG VORBIS</text>
        <text x="189" y="53" textAnchor="middle" fill="#71717a" fontSize="5.8" fontFamily="monospace">RAIN · PORTAL · MOBS</text>
        <rect x="254" y="8" width="100" height="58" fill="#18181b" stroke="#3ea66b" strokeOpacity="0.7" />
        <text x="304" y="28" textAnchor="middle" fill="#3ea66b" fontSize="6.5" fontFamily="monospace">LIVE PREVIEW</text>
        <text x="304" y="42" textAnchor="middle" fill="#f4f4f5" fontSize="6" fontFamily="monospace">SKIP EDITED BY DEFAULT</text>
        <text x="304" y="55" textAnchor="middle" fill="#71717a" fontSize="5.8" fontFamily="monospace">1-STEP UNDO BATCH</text>
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 360 74" className="w-full h-[74px]" aria-hidden="true">
      <rect x="6" y="8" width="170" height="58" fill="#18181b" stroke="#2e2e33" />
      <rect x="14" y="18" width="52" height="16" fill="#222226" stroke="#d99b38" />
      <text x="40" y="29" textAnchor="middle" fill="#f4f4f5" fontSize="6.5" fontFamily="monospace">MediaType</text>
      <rect x="70" y="18" width="44" height="16" fill="#222226" stroke="#3f3f46" />
      <text x="92" y="29" textAnchor="middle" fill="#a1a1aa" fontSize="6.5" fontFamily="monospace">Subject</text>
      <rect x="118" y="18" width="48" height="16" fill="#222226" stroke="#3f3f46" />
      <text x="142" y="29" textAnchor="middle" fill="#a1a1aa" fontSize="6.5" fontFamily="monospace">Variant</text>
      <text x="91" y="50" textAnchor="middle" fill="#71717a" fontSize="6.5" fontFamily="monospace">DRAG TAG PILLS TO REORDER</text>
      <rect x="190" y="8" width="164" height="58" fill="#18181b" stroke="#2e2e33" />
      <rect x="202" y="24" width="140" height="10" fill="#121214" stroke="#3f3f46" />
      <rect x="202" y="24" width="64" height="10" fill="#3ea66b" />
      <rect x="266" y="24" width="32" height="10" fill="#d99b38" />
      <text x="272" y="50" textAnchor="middle" fill="#a1a1aa" fontSize="6.5" fontFamily="monospace">VANILLA · WIP · DONE · IGNORED</text>
    </svg>
  );
};

export const HelpCenterModal: React.FC = () => {
  const {
    isDesktop,
    screen,
    helpSection,
    setHelpSection,
    setActiveModal,
    setNavMode,
  } = useProject();

  const [query, setQuery] = useState('');
  const [quickStartTab, setQuickStartTab] = useState<'desktop' | 'browser'>(
    isDesktop ? 'desktop' : 'browser'
  );
  const [activeGuideTab, setActiveGuideTab] = useState<EditorMiniGuide['id']>('pixel');
  const [expandedFaqs, setExpandedFaqs] = useState<Set<string>>(() => new Set(['why-jar']));
  const [shortcutFilter, setShortcutFilter] = useState<ShortcutScope | 'All'>('All');
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setQuickStartTab(isDesktop ? 'desktop' : 'browser');
  }, [isDesktop]);

  useEffect(() => {
    searchRef.current?.focus();
  }, []);

  const searchResults = useMemo(() => searchHelpItems(query), [query]);
  const isSearching = query.trim().length > 0;

  const toggleFaq = (id: string) => {
    setExpandedFaqs((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleFaqAction = (action?: 'open-roadmap' | 'open-validation') => {
    if (action === 'open-roadmap') {
      setActiveModal('roadmap');
    } else if (action === 'open-validation') {
      setNavMode('issues');
      setActiveModal(null);
    }
  };

  const filteredShortcuts = useMemo(() => {
    if (shortcutFilter === 'All') return HELP_SHORTCUTS;
    return HELP_SHORTCUTS.filter((s) => s.scope === shortcutFilter);
  }, [shortcutFilter]);

  const renderFaqList = (items: typeof HELP_FAQS, forceOpen = false) => (
    <div className="border border-[#2e2e33] divide-y divide-[#2e2e33] bg-[#121214]">
      {items.map((faq) => {
        const isOpen = forceOpen || expandedFaqs.has(faq.id);
        return (
          <div key={faq.id}>
            <button
              type="button"
              onClick={() => toggleFaq(faq.id)}
              className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#1e1e22] cursor-pointer"
            >
              <span className="text-xs font-medium text-[#f4f4f5] leading-snug">
                {faq.question}
              </span>
              <PixelIcon
                name={isOpen ? 'chevron-down' : 'chevron-right'}
                size={16}
                className="text-[#71717a] shrink-0"
              />
            </button>
            {isOpen && (
              <div className="px-4 pb-3.5 pt-0.5 text-[11px] text-[#a1a1aa] leading-relaxed border-t border-[#222226] bg-[#141417]">
                <p>{faq.answer}</p>
                {faq.action && (faq.action !== 'open-validation' || screen === 'workspace') && (
                  <div className="mt-2.5">
                    <ToolButton
                      size="xs"
                      onClick={() => handleFaqAction(faq.action)}
                    >
                      {faq.actionLabel}
                    </ToolButton>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );

  const renderShortcutRows = (items: typeof HELP_SHORTCUTS) => (
    <div className="border border-[#2e2e33] divide-y divide-[#2e2e33] bg-[#121214]">
      {items.map((s, idx) => (
        <div
          key={`${s.scope}-${s.action}-${idx}`}
          className="px-3.5 py-2 flex items-center justify-between gap-3 text-[11px]"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex items-center gap-1 shrink-0 min-w-[132px]">
              {s.keys.map((k, kIdx) => (
                <React.Fragment key={kIdx}>
                  {kIdx > 0 && <span className="text-[10px] text-[#52525b]">+</span>}
                  <KeyCap>{k}</KeyCap>
                </React.Fragment>
              ))}
            </div>
            <span className="text-[#f4f4f5] truncate">{s.action}</span>
          </div>
          <span className="font-mono-tech text-[9px] uppercase text-[#71717a] shrink-0">
            {s.scope}
          </span>
        </div>
      ))}
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75">
      <div className="w-[980px] max-w-[96vw] h-[690px] max-h-[92vh] flex flex-col bg-[#18181b] border border-[#2e2e33] rounded-[2px] overflow-hidden">
        {/* Header with Live Search */}
        <header className="h-11 px-4 shrink-0 flex items-center justify-between gap-4 bg-[#121214] border-b border-[#2e2e33]">
          <h2 className="text-xs font-semibold text-[#f4f4f5] shrink-0">
            Help Center
          </h2>

          <div className="flex-1 max-w-md flex items-center h-7 px-2 gap-1.5 bg-[#0e0e10] border border-[#2e2e33] rounded-[2px] focus-within:border-[#d99b38]">
            <PixelIcon name="search" size={16} className="text-[#71717a] scale-90" />
            <input
              ref={searchRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search guides, FAQs, shortcuts..."
              className="flex-1 min-w-0 bg-transparent text-xs text-[#f4f4f5] placeholder:text-[#71717a] outline-none"
            />
            {isSearching && (
              <>
                <span className="font-mono-tech text-[10px] text-[#71717a]">
                  {searchResults.totalCount}
                </span>
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="text-[#71717a] hover:text-[#f4f4f5] cursor-pointer"
                  title="Clear search"
                >
                  <PixelIcon name="close" size={16} className="scale-75" />
                </button>
              </>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden sm:inline font-mono-tech text-[10px] text-[#71717a]">
              F1 / Esc
            </span>
            <ToolButton variant="ghost" size="xs" onClick={() => setActiveModal(null)}>
              <PixelIcon name="close" size={16} />
            </ToolButton>
          </div>
        </header>

        {/* Docked 2-Pane Body */}
        <div className="flex-1 min-h-0 flex">
          {/* Left Category Sidebar */}
          <aside className="w-[188px] shrink-0 bg-[#121214] border-r border-[#2e2e33] flex flex-col justify-between">
            <nav className="p-2 flex flex-col gap-0.5">
              {SIDEBAR_SECTIONS.map((sec) => {
                const active = !isSearching && helpSection === sec.id;
                return (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => {
                      setQuery('');
                      setHelpSection(sec.id);
                    }}
                    className={`h-8 px-2.5 flex items-center gap-2 text-xs rounded-[2px] cursor-pointer text-left transition-colors ${
                      active
                        ? 'bg-[var(--accent-muted)] text-[var(--accent)] border border-[var(--accent)]/50'
                        : 'text-[#a1a1aa] border border-transparent hover:bg-[#1e1e22] hover:text-[#f4f4f5]'
                    }`}
                  >
                    <PixelIcon name={sec.icon} size={16} />
                    <span>{sec.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="p-3 border-t border-[#2e2e33] flex flex-col gap-1">
              <span className="font-mono-tech text-[9px] uppercase tracking-wider text-[#71717a]">
                Active Mode
              </span>
              <span className="font-mono-tech text-[10px] text-[#3ea66b]">
                {isDesktop ? 'Windows Desktop (.exe)' : 'Web Browser Mode'}
              </span>
            </div>
          </aside>

          {/* Right Scrollable Content Pane */}
          <main className="flex-1 min-w-0 min-h-0 overflow-auto p-5 bg-[#0e0e10]">
            {isSearching ? (
              <div className="flex flex-col gap-5">
                {searchResults.totalCount === 0 ? (
                  <div className="p-8 border border-[#2e2e33] bg-[#121214] text-center">
                    <div className="text-xs font-medium text-[#f4f4f5]">
                      No results for &ldquo;{query}&rdquo;
                    </div>
                    <div className="text-[11px] text-[#71717a] mt-1">
                      Try terms like <span className="font-mono-tech">.jar</span>, <span className="font-mono-tech">.ogg</span>, <span className="font-mono-tech">F3+T</span>, <span className="font-mono-tech">pixelize</span>, or <span className="font-mono-tech">purple</span>.
                    </div>
                  </div>
                ) : (
                  <>
                    {(searchResults.matchesQuickStart || searchResults.matchesLiveReload) && (
                      <div className="flex flex-wrap gap-2">
                        {searchResults.matchesQuickStart && (
                          <ToolButton
                            size="sm"
                            onClick={() => { setQuery(''); setHelpSection('quick-start'); }}
                          >
                            Jump to Quick Start Guide
                          </ToolButton>
                        )}
                        {searchResults.matchesLiveReload && (
                          <ToolButton
                            size="sm"
                            onClick={() => { setQuery(''); setHelpSection('live-reload'); }}
                          >
                            Jump to Live Reload Infographic
                          </ToolButton>
                        )}
                      </div>
                    )}

                    {searchResults.guides.length > 0 && (
                      <div className="flex flex-col gap-2">
                        <span className="inspector-heading">Editor Guides ({searchResults.guides.length})</span>
                        <div className="flex flex-col gap-2">
                          {searchResults.guides.map((g) => (
                            <div key={g.id} className="p-3 bg-[#121214] border border-[#2e2e33] rounded-[2px]">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-[#f4f4f5]">{g.title}</span>
                                <ToolButton
                                  size="xs"
                                  onClick={() => {
                                    setActiveGuideTab(g.id);
                                    setQuery('');
                                    setHelpSection('editors');
                                  }}
                                >
                                  Open Guide
                                </ToolButton>
                              </div>
                              <p className="text-[11px] text-[#a1a1aa] mt-1">{g.summary}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {searchResults.faqs.length > 0 && (
                      <div className="flex flex-col gap-2">
                        <span className="inspector-heading">FAQs ({searchResults.faqs.length})</span>
                        {renderFaqList(searchResults.faqs, true)}
                      </div>
                    )}

                    {searchResults.shortcuts.length > 0 && (
                      <div className="flex flex-col gap-2">
                        <span className="inspector-heading">Shortcuts ({searchResults.shortcuts.length})</span>
                        {renderShortcutRows(searchResults.shortcuts)}
                      </div>
                    )}
                  </>
                )}
              </div>
            ) : helpSection === 'quick-start' ? (
              <div className="flex flex-col gap-5">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold text-[#f4f4f5]">
                    Quick Start Guide
                  </h3>
                  <div className="flex items-center gap-1">
                    <ToolButton
                      size="xs"
                      active={quickStartTab === 'desktop'}
                      onClick={() => setQuickStartTab('desktop')}
                    >
                      Windows .exe Mode
                    </ToolButton>
                    <ToolButton
                      size="xs"
                      active={quickStartTab === 'browser'}
                      onClick={() => setQuickStartTab('browser')}
                    >
                      Browser Mode
                    </ToolButton>
                  </div>
                </div>

                {quickStartTab === 'desktop' ? (
                  <div className="p-4 bg-[#121214] border border-[#2e2e33] rounded-[2px] flex flex-col gap-3">
                    <div className="font-mono-tech text-[10px] text-[#3ea66b]">
                      {isDesktop ? 'ACTIVE ENVIRONMENT · ' : ''}NATIVE WINDOWS MODE
                    </div>
                    <ol className="flex flex-col gap-2 text-xs text-[#d4d4d8]">
                      <li className="flex gap-2.5">
                        <span className="font-mono-tech text-[#d99b38]">01.</span>
                        <span>PackItUp automatically detects <span className="font-mono-tech">%APPDATA%\.minecraft</span> (or click <strong>Change Path</strong> for Prism/Modrinth/CurseForge).</span>
                      </li>
                      <li className="flex gap-2.5">
                        <span className="font-mono-tech text-[#d99b38]">02.</span>
                        <span>Click <strong>Extract</strong> on any detected version <span className="font-mono-tech">.jar</span> to cache real vanilla assets in IndexedDB.</span>
                      </li>
                      <li className="flex gap-2.5">
                        <span className="font-mono-tech text-[#d99b38]">03.</span>
                        <span>Create a pack, edit textures/sounds/models, and press <KeyCap>Ctrl</KeyCap>+<KeyCap>Shift</KeyCap>+<KeyCap>P</KeyCap> to push live straight into <span className="font-mono-tech">resourcepacks/</span> and trigger <KeyCap>F3</KeyCap>+<KeyCap>T</KeyCap>.</span>
                      </li>
                    </ol>
                  </div>
                ) : (
                  <div className="p-4 bg-[#121214] border border-[#2e2e33] rounded-[2px] flex flex-col gap-3">
                    <div className="font-mono-tech text-[10px] text-[#d99b38]">
                      {!isDesktop ? 'ACTIVE ENVIRONMENT · ' : ''}BROWSER MODE (FIREFOX / CHROMIUM)
                    </div>
                    <ol className="flex flex-col gap-2 text-xs text-[#d4d4d8]">
                      <li className="flex gap-2.5">
                        <span className="font-mono-tech text-[#d99b38]">01.</span>
                        <span>Click <strong>Select Version .jar File</strong> and pick your local <span className="font-mono-tech">.minecraft/versions/&lt;ver&gt;/&lt;ver&gt;.jar</span>.</span>
                      </li>
                      <li className="flex gap-2.5">
                        <span className="font-mono-tech text-[#d99b38]">02.</span>
                        <span>PackItUp parses <span className="font-mono-tech">version.json</span> and caches assets locally inside your browser’s IndexedDB—nothing is uploaded.</span>
                      </li>
                      <li className="flex gap-2.5">
                        <span className="font-mono-tech text-[#d99b38]">03.</span>
                        <span>Use <strong>Export Resource Pack</strong> to download a ready-to-use <span className="font-mono-tech">.zip</span> (or connect <span className="font-mono-tech">.minecraft</span> directly in Chromium).</span>
                      </li>
                    </ol>
                  </div>
                )}

                {/* Visual Diagram: Save vs Export vs Push */}
                <div className="flex flex-col gap-2">
                  <span className="inspector-heading">Save vs. Export vs. Push to Game</span>
                  <div className="p-3 bg-[#121214] border border-[#2e2e33] grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div className="p-3 bg-[#18181b] border border-[#2e2e33] flex flex-col gap-2">
                      <div className="font-mono-tech text-[10px] text-[#539bf5]">SAVE (.packitup)</div>
                      <div className="text-xs font-semibold text-[#f4f4f5]">Delta Project</div>
                      <div className="text-[11px] text-[#a1a1aa] leading-snug">
                        Tiny archive with <span className="font-mono-tech">project.json</span> + only edited files. Use for backups and continuing work later.
                      </div>
                      <div className="mt-auto pt-1"><KeyCap>Ctrl + S</KeyCap></div>
                    </div>
                    <div className="p-3 bg-[#18181b] border border-[#2e2e33] flex flex-col gap-2">
                      <div className="font-mono-tech text-[10px] text-[#3ea66b]">EXPORT (.zip)</div>
                      <div className="text-xs font-semibold text-[#f4f4f5]">Shareable Pack</div>
                      <div className="text-[11px] text-[#a1a1aa] leading-snug">
                        Compiles <span className="font-mono-tech">pack.mcmeta</span>, <span className="font-mono-tech">pack.png</span>, and edits into a clean Minecraft-ready <span className="font-mono-tech">.zip</span>.
                      </div>
                      <div className="mt-auto pt-1 font-mono-tech text-[10px] text-[#71717a]">File → Export</div>
                    </div>
                    <div className="p-3 bg-[#18181b] border border-[#d99b38]/60 flex flex-col gap-2">
                      <div className="font-mono-tech text-[10px] text-[#d99b38]">PUSH TO GAME</div>
                      <div className="text-xs font-semibold text-[#f4f4f5]">Live Uncompressed</div>
                      <div className="text-[11px] text-[#a1a1aa] leading-snug">
                        Delta-syncs changed files straight to <span className="font-mono-tech">resourcepacks/Pack/</span> and triggers <span className="font-mono-tech">F3+T</span> in <span className="font-mono-tech">.exe</span>.
                      </div>
                      <div className="mt-auto pt-1"><KeyCap>Ctrl + Shift + P</KeyCap></div>
                    </div>
                  </div>
                </div>
              </div>
            ) : helpSection === 'editors' ? (
              <div className="flex flex-col gap-4">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <h3 className="text-sm font-semibold text-[#f4f4f5]">Editor Mini-Guides</h3>
                  <div className="flex flex-wrap gap-1">
                    {EDITOR_MINI_GUIDES.map((g) => (
                      <ToolButton
                        key={g.id}
                        size="xs"
                        active={activeGuideTab === g.id}
                        onClick={() => setActiveGuideTab(g.id)}
                      >
                        {g.shortLabel}
                      </ToolButton>
                    ))}
                  </div>
                </div>

                {EDITOR_MINI_GUIDES.filter((g) => g.id === activeGuideTab).map((g) => (
                  <div key={g.id} className="p-4 bg-[#121214] border border-[#2e2e33] rounded-[2px] flex flex-col gap-4">
                    <div>
                      <div className="text-sm font-semibold text-[#f4f4f5]">{g.title}</div>
                      <p className="text-xs text-[#a1a1aa] mt-1 leading-relaxed">{g.summary}</p>
                    </div>
                    <div className="p-2 bg-[#0e0e10] border border-[#2e2e33]">
                      <EditorSchematic id={g.id} />
                    </div>
                    <ul className="flex flex-col gap-2 text-xs text-[#d4d4d8]">
                      {g.points.map((pt, i) => (
                        <li key={i} className="flex items-start gap-2.5">
                          <span className="w-1.5 h-1.5 bg-[#d99b38] mt-1.5 shrink-0" />
                          <span className="leading-relaxed">{pt}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            ) : helpSection === 'live-reload' ? (
              <div className="flex flex-col gap-3">
                <h3 className="text-sm font-semibold text-[#f4f4f5]">
                  Live Reload Setup & Troubleshooting
                </h3>
                <LiveReloadInfographicContent />
              </div>
            ) : helpSection === 'faqs' ? (
              <div className="flex flex-col gap-3">
                <h3 className="text-sm font-semibold text-[#f4f4f5]">
                  Frequently Asked Questions
                </h3>
                {renderFaqList(HELP_FAQS)}
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <h3 className="text-sm font-semibold text-[#f4f4f5]">
                    Keyboard Shortcuts
                  </h3>
                  <div className="flex flex-wrap gap-1">
                    {(['All', 'Global', 'Pixel Studio', 'Audio Splicer', 'Live Reload'] as const).map(
                      (scope) => (
                        <ToolButton
                          key={scope}
                          size="xs"
                          active={shortcutFilter === scope}
                          onClick={() => setShortcutFilter(scope)}
                        >
                          {scope}
                        </ToolButton>
                      )
                    )}
                  </div>
                </div>
                {renderShortcutRows(filteredShortcuts)}
              </div>
            )}
          </main>
        </div>
      </div>
    </div>
  );
};
