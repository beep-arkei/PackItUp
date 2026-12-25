import React, { useEffect, useState } from 'react';
import { useProject } from '../../state/ProjectContext';
import { PrecisionSlider } from '../ui/PrecisionSlider';
import { ToolButton } from '../ui/ToolButton';
import { PixelIcon } from '../ui/PixelIcon';
import { EmptyState } from '../ui/EmptyState';

interface VariantOption {
  model: string;
  weight?: number;
  x?: number;
  y?: number;
}

interface BlockstateJson {
  variants?: Record<string, VariantOption | VariantOption[]>;
  multipart?: unknown[];
}

export const BlockstateEditor: React.FC<{ path: string }> = ({ path }) => {
  const { readAssetData, saveAssetEdit, pushToast } = useProject();
  const [data, setData] = useState<BlockstateJson>({});
  const [rawMode, setRawMode] = useState(false);
  const [rawText, setRawText] = useState('{}');
  const [rolledResult, setRolledResult] = useState<Record<string, string>>({});
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    void readAssetData(path).then((bin) => {
      if (!bin) {
        setMissing(true);
        return;
      }
      const text = new TextDecoder().decode(bin.data);
      setRawText(text);
      try {
        const parsed = JSON.parse(text) as BlockstateJson;
        setData(parsed);
        if (!parsed.variants) setRawMode(true);
      } catch {
        setRawMode(true);
      }
    });
  }, [path, readAssetData]);

  const handleSave = async () => {
    const out = rawMode ? rawText : JSON.stringify(data, null, 2);
    try {
      JSON.parse(out);
    } catch {
      pushToast('Invalid JSON syntax.', 'error');
      return;
    }
    await saveAssetEdit(path, out, { mimeType: 'application/json' });
    setRawText(out);
    pushToast(`Saved ${path.split('/').pop()}.`, 'success');
  };

  const rollVariant = (key: string, options: VariantOption[]) => {
    const total = options.reduce((s, o) => s + (o.weight ?? 1), 0);
    let r = Math.random() * total;
    for (let i = 0; i < options.length; i++) {
      r -= options[i].weight ?? 1;
      if (r <= 0) {
        setRolledResult((prev) => ({ ...prev, [key]: `#${i + 1}: ${options[i].model}` }));
        return;
      }
    }
  };

  if (missing) {
    return <EmptyState title="Blockstate not loaded" message={`Missing file: ${path}`} />;
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--bg-app)]">
      <div className="h-9 px-2.5 shrink-0 flex items-center justify-between bg-[var(--bg-panel)] border-b border-[var(--border)]">
        <span className="font-mono-tech text-[11px] text-[var(--text-secondary)] truncate">{path}</span>
        <div className="flex items-center gap-1.5">
          <ToolButton
            size="xs"
            active={rawMode}
            onClick={() => {
              if (!rawMode) setRawText(JSON.stringify(data, null, 2));
              else {
                try {
                  setData(JSON.parse(rawText));
                } catch {
                  pushToast('Fix JSON syntax first.', 'error');
                  return;
                }
              }
              setRawMode((v) => !v);
            }}
          >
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
          className="flex-1 w-full p-3 font-mono-tech text-xs bg-[var(--bg-canvas)] text-[var(--text-primary)] outline-none resize-none"
        />
      ) : (
        <div className="flex-1 overflow-auto p-4 bg-[var(--bg-canvas)] flex flex-col gap-4">
          {Object.entries(data.variants ?? {}).map(([key, rawVal]) => {
            const options: VariantOption[] = Array.isArray(rawVal) ? rawVal : [rawVal];
            const totalWeight = options.reduce((s, o) => s + (o.weight ?? 1), 0);

            const setOptions = (next: VariantOption[]) => {
              setData((prev) => ({
                ...prev,
                variants: {
                  ...prev.variants,
                  [key]: next.length === 1 ? next[0] : next,
                },
              }));
            };

            return (
              <div key={key} className="p-3 bg-[var(--bg-panel)] border border-[var(--border)] flex flex-col gap-3">
                <div className="flex items-center justify-between border-b border-[var(--border)] pb-2">
                  <span className="font-mono-tech text-xs font-semibold text-[var(--text-primary)]">
                    variant: "{key || 'default'}"
                  </span>
                  <div className="flex items-center gap-1.5">
                    {rolledResult[key] && (
                      <span className="font-mono-tech text-[10px] text-[var(--accent)]">
                        Rolled {rolledResult[key]}
                      </span>
                    )}
                    <ToolButton size="xs" onClick={() => rollVariant(key, options)}>
                      <PixelIcon name="shuffle" size={16} />
                      Roll Random Preview
                    </ToolButton>
                    <ToolButton
                      size="xs"
                      onClick={() =>
                        setOptions([...options, { model: options[0]?.model ?? 'minecraft:block/stone', weight: 1 }])
                      }
                    >
                      <PixelIcon name="plus" size={16} />
                      Add Model
                    </ToolButton>
                  </div>
                </div>

                {/* Weight bar */}
                <div className="h-2.5 flex w-full bg-[var(--bg-canvas)] border border-[var(--border)] overflow-hidden">
                  {options.map((opt, idx) => {
                    const pct = ((opt.weight ?? 1) / Math.max(1, totalWeight)) * 100;
                    const opacity = 0.45 + ((idx % 3) * 0.25);
                    return (
                      <div
                        key={idx}
                        title={`${opt.model}: ${pct.toFixed(1)}%`}
                        className="h-full border-r border-black/40"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: 'var(--accent)',
                          opacity,
                        }}
                      />
                    );
                  })}
                </div>

                <div className="flex flex-col gap-2">
                  {options.map((opt, idx) => {
                    const pct = ((opt.weight ?? 1) / Math.max(1, totalWeight)) * 100;
                    return (
                      <div key={idx} className="p-2 bg-[var(--bg-elevated)] border border-[var(--border)] flex items-center gap-3">
                        <input
                          type="text"
                          value={opt.model}
                          onChange={(e) => {
                            const next = [...options];
                            next[idx] = { ...opt, model: e.target.value };
                            setOptions(next);
                          }}
                          className="flex-1 min-w-0 h-7 px-2 font-mono-tech text-xs bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px]"
                        />
                        <div className="w-40">
                          <PrecisionSlider
                            label="Weight"
                            value={opt.weight ?? 1}
                            min={1}
                            max={100}
                            labelWidth="w-11"
                            onChange={(v) => {
                              const next = [...options];
                              next[idx] = { ...opt, weight: v };
                              setOptions(next);
                            }}
                          />
                        </div>
                        <span className="font-mono-tech text-[10px] text-[var(--accent)] w-12 text-right">
                          {pct.toFixed(1)}%
                        </span>
                        <ToolButton
                          size="xs"
                          variant="ghost"
                          disabled={options.length <= 1}
                          onClick={() => setOptions(options.filter((_, i) => i !== idx))}
                        >
                          <PixelIcon name="trash" size={16} />
                        </ToolButton>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
