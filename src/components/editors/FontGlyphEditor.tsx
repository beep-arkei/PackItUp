import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useProject } from '../../state/ProjectContext';
import { useEditorDirtyGuard } from '../../core/useEditorDirtyGuard';
import { PrecisionSlider } from '../ui/PrecisionSlider';
import { ToolButton } from '../ui/ToolButton';
import { PixelIcon } from '../ui/PixelIcon';
import { EmptyState } from '../ui/EmptyState';

interface FontProvider {
  type: string;
  file?: string;
  ascent?: number;
  height?: number;
  chars?: string[];
}

interface FontJson {
  providers?: FontProvider[];
}

export const FontGlyphEditor: React.FC<{ path: string }> = ({ path }) => {
  const { assets, readAssetData, saveAssetEdit, pushToast } = useProject();
  const [fontData, setFontData] = useState<FontJson>({ providers: [] });
  const [rawMode, setRawMode] = useState(false);
  const [rawText, setRawText] = useState('{}');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [chatSample, setChatSample] = useState('Hello Minecraft!');
  const [glyphUrl, setGlyphUrl] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const savedSnapRef = useRef<{ raw: string; pretty: string }>({ raw: '{}', pretty: '{}' });

  const fontTextures = useMemo(
    () =>
      assets
        .filter((a) => a.tags.mediaType === 'texture' && a.path.includes('/textures/'))
        .map((a) => `minecraft:${a.path.replace(/^assets\/minecraft\/textures\//, '')}`),
    [assets]
  );

  useEffect(() => {
    void readAssetData(path).then((bin) => {
      if (!bin) {
        setMissing(true);
        return;
      }
      const text = new TextDecoder().decode(bin.data);
      setRawText(text);
      try {
        const parsed = JSON.parse(text) as FontJson;
        savedSnapRef.current = { raw: text, pretty: JSON.stringify(parsed, null, 2) };
        setFontData(parsed);
      } catch {
        savedSnapRef.current = { raw: text, pretty: '{}' };
        setRawMode(true);
      }
    });
  }, [path, readAssetData]);

  const providers = fontData.providers ?? [];
  const active = providers[selectedIdx];

  useEffect(() => {
    if (!active?.file || active.type !== 'bitmap') {
      setGlyphUrl(null);
      return;
    }
    const texPath = `assets/minecraft/textures/${active.file.replace(/^minecraft:/, '')}`;
    let url: string | null = null;
    void readAssetData(texPath).then((bin) => {
      if (!bin) {
        setGlyphUrl(null);
        return;
      }
      url = URL.createObjectURL(new Blob([bin.data], { type: 'image/png' }));
      setGlyphUrl(url);
    });
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [active?.file, active?.type, readAssetData]);

  const updateActive = (patch: Partial<FontProvider>) => {
    setFontData((prev) => ({
      ...prev,
      providers: (prev.providers ?? []).map((p, i) => (i === selectedIdx ? { ...p, ...patch } : p)),
    }));
  };

  const handleSave = async (): Promise<boolean> => {
    const out = rawMode ? rawText : JSON.stringify(fontData, null, 2);
    try {
      const parsed = JSON.parse(out) as FontJson;
      savedSnapRef.current = { raw: out, pretty: JSON.stringify(parsed, null, 2) };
    } catch {
      pushToast('Invalid JSON syntax.', 'error');
      return false;
    }
    await saveAssetEdit(path, out, { mimeType: 'application/json' });
    setRawText(out);
    pushToast(`Saved ${path.split('/').pop()}.`, 'success');
    return true;
  };

  const isDirty = !missing && (rawMode ? rawText !== savedSnapRef.current.raw : JSON.stringify(fontData, null, 2) !== savedSnapRef.current.pretty);
  useEditorDirtyGuard(path, isDirty, handleSave);

  if (missing) {
    return <EmptyState title="Font JSON not loaded" message={`Missing file: ${path}`} />;
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--bg-app)]">
      <div className="h-9 px-2.5 shrink-0 flex items-center justify-between bg-[var(--bg-panel)] border-b border-[var(--border)]">
        <span className="font-mono-tech text-[11px] text-[var(--text-secondary)]">
          {path} — {providers.length} providers
        </span>
        <div className="flex items-center gap-1.5">
          <ToolButton size="xs" active={rawMode} onClick={() => {
            if (!rawMode) setRawText(JSON.stringify(fontData, null, 2));
            else {
              try { setFontData(JSON.parse(rawText)); } catch { pushToast('Fix JSON syntax first.', 'error'); return; }
            }
            setRawMode((v) => !v);
          }}>
            <PixelIcon name="code" size={16} />
            Raw JSON
          </ToolButton>
          <ToolButton size="xs" variant="primary" onClick={() => void handleSave()}>
            <PixelIcon name="save" size={16} />
            Save
          </ToolButton>
        </div>
      </div>

      {rawMode ? (
        <textarea
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          spellCheck={false}
          className="flex-1 w-full p-3 font-mono-tech text-xs bg-[var(--bg-canvas)] outline-none resize-none"
        />
      ) : (
        <div className="flex-1 min-h-0 flex">
          <aside className="w-[240px] shrink-0 bg-[var(--bg-panel)] border-r border-[var(--border)] flex flex-col">
            <div className="p-2 border-b border-[var(--border)] flex items-center justify-between">
              <span className="inspector-heading">Providers</span>
              <ToolButton
                size="xs"
                onClick={() => {
                  const next = [
                    ...providers,
                    { type: 'bitmap', file: fontTextures[0] ?? 'minecraft:font/ascii.png', ascent: 7, height: 8, chars: ['\uE000'] },
                  ];
                  setFontData({ providers: next });
                  setSelectedIdx(next.length - 1);
                }}
              >
                <PixelIcon name="plus" size={16} />
              </ToolButton>
            </div>
            <div className="flex-1 overflow-auto divide-y divide-[var(--border)]">
              {providers.map((p, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setSelectedIdx(i)}
                  className={`w-full px-2.5 py-2 text-left text-[11px] cursor-pointer ${
                    i === selectedIdx
                      ? 'bg-[var(--accent-muted)] text-[var(--accent)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  <div className="font-mono-tech font-medium">{p.type}</div>
                  <div className="font-mono-tech text-[10px] text-[var(--text-muted)] truncate">
                    {p.file ?? `#${i}`}
                  </div>
                </button>
              ))}
            </div>
          </aside>

          <div className="flex-1 min-w-0 overflow-auto p-4 bg-[var(--bg-canvas)]">
            {!active ? (
              <div className="text-xs text-[var(--text-muted)]">Select or add a font provider.</div>
            ) : (
              <div className="max-w-xl flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <span className="inspector-heading">Bitmap Provider</span>
                  <ToolButton
                    size="xs"
                    variant="danger"
                    onClick={() => {
                      const next = providers.filter((_, i) => i !== selectedIdx);
                      setFontData({ providers: next });
                      setSelectedIdx(Math.max(0, selectedIdx - 1));
                    }}
                  >
                    Remove
                  </ToolButton>
                </div>

                {active.type === 'bitmap' && (
                  <>
                    <label className="flex flex-col gap-1">
                      <span className="inspector-heading">Texture File</span>
                      <input
                        list="packitup-font-tex"
                        value={active.file ?? ''}
                        onChange={(e) => updateActive({ file: e.target.value })}
                        className="h-7 px-2 font-mono-tech text-xs bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px]"
                      />
                      <datalist id="packitup-font-tex">
                        {fontTextures.slice(0, 400).map((t) => (
                          <option key={t} value={t} />
                        ))}
                      </datalist>
                    </label>

                    <div className="grid grid-cols-2 gap-3">
                      <PrecisionSlider label="Ascent" value={active.ascent ?? 7} min={-16} max={32} onChange={(v) => updateActive({ ascent: v })} />
                      <PrecisionSlider label="Height" value={active.height ?? 8} min={1} max={32} onChange={(v) => updateActive({ height: v })} />
                    </div>

                    <label className="flex flex-col gap-1">
                      <span className="inspector-heading">Chars Mapping (one row per line)</span>
                      <textarea
                        rows={4}
                        value={(active.chars ?? []).join('\n')}
                        onChange={(e) => updateActive({ chars: e.target.value.split('\n') })}
                        className="p-2 font-mono-tech text-xs bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px]"
                      />
                    </label>

                    {/* Live Chat Preview */}
                    <div className="flex flex-col gap-1.5">
                      <span className="inspector-heading">Chat Preview</span>
                      <input
                        type="text"
                        value={chatSample}
                        onChange={(e) => setChatSample(e.target.value)}
                        className="h-7 px-2 text-xs bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px]"
                      />
                      <div className="p-2.5 bg-black/75 border border-[#444] flex items-center gap-2 font-mc-preview text-sm text-white">
                        {glyphUrl && (
                          <img
                            src={glyphUrl}
                            alt=""
                            className="pixelated shrink-0"
                            style={{
                              height: `${Math.max(8, (active.height ?? 8) * 2)}px`,
                              transform: `translateY(${((active.height ?? 8) - (active.ascent ?? 7)) * -0.5}px)`,
                            }}
                          />
                        )}
                        <span>{chatSample}</span>
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
