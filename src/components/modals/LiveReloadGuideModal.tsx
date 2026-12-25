import React from 'react';
import { useProject } from '../../state/ProjectContext';
import { ToolButton } from '../ui/ToolButton';
import { PixelIcon } from '../ui/PixelIcon';

const KeyCap: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span className="inline-flex items-center justify-center h-5 px-1.5 font-mono-tech text-[10px] font-semibold bg-[#222226] text-[#f4f4f5] border border-[#3f3f46] border-b-2 border-b-[#121214] rounded-[2px]">
    {children}
  </span>
);

export const LiveReloadGuideModal: React.FC = () => {
  const { setActiveModal, isDesktop } = useProject();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75">
      <div className="w-[780px] max-w-[95vw] max-h-[90vh] flex flex-col bg-[#18181b] border border-[#2e2e33] rounded-[2px]">
        {/* Header */}
        <div className="h-10 px-4 shrink-0 flex items-center justify-between bg-[#121214] border-b border-[#2e2e33]">
          <div className="flex items-center gap-3">
            <h2 className="text-xs font-semibold text-[#f4f4f5]">
              How to Use Live Reload
            </h2>
            {!isDesktop && (
              <span className="font-mono-tech text-[9px] px-1.5 py-0.5 bg-[var(--accent-muted)] border border-[var(--accent)]/40 text-[var(--accent)]">
                Auto F3+T requires Windows .exe
              </span>
            )}
          </div>
          <ToolButton variant="ghost" size="xs" onClick={() => setActiveModal(null)}>
            <PixelIcon name="close" size={16} />
          </ToolButton>
        </div>

        {/* 4-Step Visual Infographic Grid */}
        <div className="flex-1 min-h-0 overflow-auto p-5 flex flex-col gap-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* Step 01 */}
            <div className="p-4 bg-[#121214] border border-[#2e2e33] rounded-[2px] flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="font-mono-tech text-[10px] font-semibold text-[#d99b38]">
                  STEP 01 — INITIAL PUSH & LOAD
                </span>
              </div>
              <div className="h-20 bg-[#0e0e10] border border-[#2e2e33] flex items-center justify-center px-3">
                <svg viewBox="0 0 280 56" className="w-full h-14" aria-hidden="true">
                  <rect x="6" y="10" width="84" height="36" fill="#18181b" stroke="#3f3f46" />
                  <text x="48" y="31" textAnchor="middle" fill="#d99b38" fontSize="9" fontFamily="monospace">
                    PackItUp
                  </text>
                  <line x1="94" y1="28" x2="122" y2="28" stroke="#d99b38" strokeWidth="1.5" />
                  <polygon points="122,24 130,28 122,32" fill="#d99b38" />
                  <rect x="134" y="10" width="140" height="36" fill="#18181b" stroke="#3ea66b" />
                  <text x="204" y="25" textAnchor="middle" fill="#f4f4f5" fontSize="8" fontFamily="monospace">
                    resourcepacks/Pack/
                  </text>
                  <text x="204" y="38" textAnchor="middle" fill="#3ea66b" fontSize="7" fontFamily="monospace">
                    UNCOMPRESSED FOLDER
                  </text>
                </svg>
              </div>
              <div className="text-[11px] text-[#a1a1aa] leading-relaxed">
                Click <span className="text-[#f4f4f5] font-medium">Push to Game</span> once to create the uncompressed pack folder, then enable it in Minecraft under <span className="font-mono-tech text-[#f4f4f5]">Options → Resource Packs</span>.
              </div>
            </div>

            {/* Step 02 */}
            <div className="p-4 bg-[#121214] border border-[#2e2e33] rounded-[2px] flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="font-mono-tech text-[10px] font-semibold text-[#d99b38]">
                  STEP 02 — PRO TIP: NO AUTO-PAUSE
                </span>
                <div className="flex items-center gap-1">
                  <KeyCap>F3</KeyCap>
                  <span className="text-[10px] text-[#71717a]">+</span>
                  <KeyCap>P</KeyCap>
                </div>
              </div>
              <div className="h-20 bg-[#0e0e10] border border-[#2e2e33] flex items-center justify-center px-3">
                <svg viewBox="0 0 280 56" className="w-full h-14" aria-hidden="true">
                  <rect x="14" y="8" width="118" height="40" fill="#18181b" stroke="#3f3f46" />
                  <text x="73" y="24" textAnchor="middle" fill="#71717a" fontSize="7" fontFamily="monospace">
                    PAUSE ON LOST FOCUS
                  </text>
                  <text x="73" y="38" textAnchor="middle" fill="#dc5252" fontSize="10" fontWeight="700" fontFamily="monospace">
                    DISABLED
                  </text>
                  <rect x="148" y="8" width="118" height="40" fill="#18181b" stroke="#d99b38" />
                  <text x="207" y="24" textAnchor="middle" fill="#a1a1aa" fontSize="7" fontFamily="monospace">
                    DUAL / SPLIT SCREEN
                  </text>
                  <text x="207" y="38" textAnchor="middle" fill="#3ea66b" fontSize="9" fontWeight="700" fontFamily="monospace">
                    LIVE VIEW
                  </text>
                </svg>
              </div>
              <div className="text-[11px] text-[#a1a1aa] leading-relaxed">
                Inside Minecraft, press <KeyCap>F3</KeyCap> + <KeyCap>P</KeyCap> once to turn off <em>Pause on Lost Focus</em> so textures stay visible live while you edit.
              </div>
            </div>

            {/* Step 03 */}
            <div className="p-4 bg-[#121214] border border-[#2e2e33] rounded-[2px] flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="font-mono-tech text-[10px] font-semibold text-[#d99b38]">
                  STEP 03 — EDIT & DELTA PUSH
                </span>
                <div className="flex items-center gap-1">
                  <KeyCap>Ctrl</KeyCap>
                  <KeyCap>Shift</KeyCap>
                  <KeyCap>P</KeyCap>
                </div>
              </div>
              <div className="h-20 bg-[#0e0e10] border border-[#2e2e33] flex items-center justify-center px-3">
                <svg viewBox="0 0 280 56" className="w-full h-14" aria-hidden="true">
                  <rect x="10" y="10" width="60" height="36" fill="#18181b" stroke="#2e2e33" />
                  <text x="40" y="31" textAnchor="middle" fill="#52525b" fontSize="7" fontFamily="monospace">
                    SKIP (140)
                  </text>
                  <rect x="82" y="10" width="90" height="36" fill="#222226" stroke="#d99b38" />
                  <text x="127" y="25" textAnchor="middle" fill="#d99b38" fontSize="8" fontFamily="monospace">
                    CHANGED (2)
                  </text>
                  <text x="127" y="37" textAnchor="middle" fill="#f4f4f5" fontSize="7" fontFamily="monospace">
                    HASH DIFF ONLY
                  </text>
                  <line x1="176" y1="28" x2="200" y2="28" stroke="#d99b38" strokeWidth="1.5" />
                  <polygon points="200,24 208,28 200,32" fill="#d99b38" />
                  <rect x="212" y="10" width="58" height="36" fill="#18181b" stroke="#3ea66b" />
                  <text x="241" y="31" textAnchor="middle" fill="#3ea66b" fontSize="9" fontFamily="monospace">
                    ~8 ms
                  </text>
                </svg>
              </div>
              <div className="text-[11px] text-[#a1a1aa] leading-relaxed">
                Make any texture, sound, or model edit and hit <span className="font-mono-tech text-[#f4f4f5]">Ctrl+Shift+P</span>. Only modified or removed files sync—never a locked <span className="font-mono-tech">.zip</span>.
              </div>
            </div>

            {/* Step 04 */}
            <div className="p-4 bg-[#121214] border border-[#2e2e33] rounded-[2px] flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="font-mono-tech text-[10px] font-semibold text-[#d99b38]">
                  STEP 04 — INSTANT RELOAD
                </span>
                <div className="flex items-center gap-1">
                  <KeyCap>F3</KeyCap>
                  <span className="text-[10px] text-[#71717a]">+</span>
                  <KeyCap>T</KeyCap>
                </div>
              </div>
              <div className="h-20 bg-[#0e0e10] border border-[#2e2e33] flex items-center justify-center px-3">
                <svg viewBox="0 0 280 56" className="w-full h-14" aria-hidden="true">
                  <rect x="8" y="10" width="68" height="36" fill="#18181b" stroke="#3f3f46" />
                  <text x="42" y="25" textAnchor="middle" fill="#f4f4f5" fontSize="8" fontFamily="monospace">
                    FOCUS
                  </text>
                  <text x="42" y="37" textAnchor="middle" fill="#71717a" fontSize="7" fontFamily="monospace">
                    GLFW30
                  </text>
                  <line x1="78" y1="28" x2="96" y2="28" stroke="#d99b38" strokeWidth="1.5" />
                  <polygon points="96,24 102,28 96,32" fill="#d99b38" />
                  <rect x="104" y="10" width="72" height="36" fill="#222226" stroke="#d99b38" />
                  <text x="140" y="25" textAnchor="middle" fill="#d99b38" fontSize="8" fontFamily="monospace">
                    SendInput
                  </text>
                  <text x="140" y="37" textAnchor="middle" fill="#f4f4f5" fontSize="8" fontFamily="monospace">
                    F3 + T
                  </text>
                  <line x1="178" y1="28" x2="196" y2="28" stroke="#3ea66b" strokeWidth="1.5" />
                  <polygon points="196,24 202,28 196,32" fill="#3ea66b" />
                  <rect x="204" y="10" width="68" height="36" fill="#18181b" stroke="#3ea66b" />
                  <text x="238" y="25" textAnchor="middle" fill="#3ea66b" fontSize="8" fontFamily="monospace">
                    RETURN
                  </text>
                  <text x="238" y="37" textAnchor="middle" fill="#71717a" fontSize="7" fontFamily="monospace">
                    OPTIONAL
                  </text>
                </svg>
              </div>
              <div className="text-[11px] text-[#a1a1aa] leading-relaxed">
                Windows <span className="font-mono-tech text-[#f4f4f5]">.exe</span> verifies the Minecraft window focus via Win32 FFI (<span className="font-mono-tech">koffi</span>), emits scan-code <span className="font-mono-tech">F3+T</span>, and optionally returns focus.
              </div>
            </div>
          </div>

          {/* Troubleshooting Strip */}
          <div className="border border-[#2e2e33] bg-[#121214] p-3 flex flex-col gap-2">
            <span className="inspector-heading">Troubleshooting</span>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[11px]">
              <div className="border-l-2 border-[#d99b38] pl-2.5">
                <div className="font-medium text-[#f4f4f5]">Pause menu blocking</div>
                <div className="text-[#71717a] text-[10px] leading-snug">
                  Press <span className="font-mono-tech">F3+P</span> once to disable Pause on Lost Focus.
                </div>
              </div>
              <div className="border-l-2 border-[#dc5252] pl-2.5">
                <div className="font-medium text-[#f4f4f5]">Admin window (UIPI)</div>
                <div className="text-[#71717a] text-[10px] leading-snug">
                  Windows blocks keystrokes into elevated Minecraft—press <span className="font-mono-tech">F3+T</span> manually or run both standard user.
                </div>
              </div>
              <div className="border-l-2 border-[#539bf5] pl-2.5">
                <div className="font-medium text-[#f4f4f5]">Chat box open</div>
                <div className="text-[#71717a] text-[10px] leading-snug">
                  Don&apos;t push while typing in Minecraft chat, as <span className="font-mono-tech">T</span> may enter text instead of reloading.
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="h-11 px-4 shrink-0 flex items-center justify-end bg-[#121214] border-t border-[#2e2e33]">
          <ToolButton size="sm" variant="primary" onClick={() => setActiveModal(null)}>
            Got It
          </ToolButton>
        </div>
      </div>
    </div>
  );
};
