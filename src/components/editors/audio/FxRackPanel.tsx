import React from 'react';
import { RotaryDial } from '../../ui/RotaryDial';
import { ToggleSwitch } from '../../ui/ToggleSwitch';
import { ToolButton } from '../../ui/ToolButton';
import { PixelIcon } from '../../ui/PixelIcon';
import { AUDIO_FX_PRESETS, type AudioFxPresetId } from '../../../core/audioEditOps';
import type {
  BitcrusherParams,
  CompressorParams,
  DelayParams,
  DistortionParams,
  Eq3Params,
  FilterParams,
  FxModuleState,
  ReverbParams,
} from './studioTypes';

interface FxRackPanelProps {
  modules: FxModuleState[];
  onChange: (next: FxModuleState[]) => void;
  onReset: () => void;
  onApplyPreset?: (presetId: AudioFxPresetId, suggestedPitch?: number) => void;
}

export const FxRackPanel: React.FC<FxRackPanelProps> = ({
  modules,
  onChange,
  onReset,
  onApplyPreset,
}) => {
  const patchModule = (id: string, patch: Partial<FxModuleState>) => {
    onChange(modules.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  };

  const patchParams = (id: string, paramPatch: Record<string, unknown>) => {
    onChange(
      modules.map((m) =>
        m.id === id ? { ...m, params: { ...(m.params as unknown as Record<string, unknown>), ...paramPatch } as unknown as FxModuleState['params'] } : m
      )
    );
  };

  const move = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= modules.length) return;
    const next = [...modules];
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item);
    onChange(next);
  };

  return (
    <aside className="w-[290px] shrink-0 h-full overflow-auto bg-[var(--bg-panel)] border-l border-[var(--border)] p-3 flex flex-col gap-2.5">
      <div className="flex items-center justify-between pb-1 border-b border-[var(--border)]">
        <span className="inspector-heading">FX Rack (Live + Export)</span>
        <ToolButton size="xs" variant="ghost" onClick={onReset}>
          Reset
        </ToolButton>
      </div>

      {/* Minecraft FX Presets */}
      <select
        defaultValue=""
        onChange={(e) => {
          const id = e.target.value as AudioFxPresetId;
          e.target.value = '';
          const preset = AUDIO_FX_PRESETS.find((p) => p.id === id);
          if (!preset) return;
          if (onApplyPreset) {
            onApplyPreset(id, preset.suggestedPitchSemitones);
          } else {
            onChange(preset.apply());
          }
        }}
        className="h-7 px-2 text-[11px] bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px] text-[var(--text-primary)]"
      >
        <option value="">Apply Minecraft FX Preset...</option>
        {AUDIO_FX_PRESETS.map((p) => (
          <option key={p.id} value={p.id}>
            {p.label}
          </option>
        ))}
      </select>

      {modules.map((mod, idx) => (
        <div
          key={mod.id}
          className={`p-2.5 bg-[var(--bg-elevated)] border rounded-[2px] flex flex-col gap-2 ${
            mod.enabled ? 'border-[var(--accent)]/60' : 'border-[var(--border)] opacity-85'
          }`}
        >
          <div className="flex items-center justify-between gap-1.5">
            <ToggleSwitch
              checked={mod.enabled}
              onChange={(v) => patchModule(mod.id, { enabled: v })}
              label={mod.label}
            />
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                disabled={idx === 0}
                onClick={() => move(idx, -1)}
                title="Move earlier in chain"
                className="p-0.5 text-[var(--text-muted)] hover:text-[var(--accent)] disabled:opacity-30 cursor-pointer"
              >
                <PixelIcon name="chevron-up" size={16} className="scale-75" />
              </button>
              <button
                type="button"
                disabled={idx === modules.length - 1}
                onClick={() => move(idx, 1)}
                title="Move later in chain"
                className="p-0.5 text-[var(--text-muted)] hover:text-[var(--accent)] disabled:opacity-30 cursor-pointer"
              >
                <PixelIcon name="chevron-down" size={16} className="scale-75" />
              </button>
            </div>
          </div>

          {mod.enabled && (
            <div className="pt-1 border-t border-[var(--border)] flex flex-col gap-2">
              {mod.type === 'eq3' && (() => {
                const p = mod.params as Eq3Params;
                return (
                  <div className="flex justify-around">
                    <RotaryDial label="Low" value={p.lowGainDb} min={-18} max={18} step={0.5} defaultValue={0} unit="dB" size={38} onChange={(v) => patchParams(mod.id, { lowGainDb: v })} />
                    <RotaryDial label="Mid" value={p.midGainDb} min={-18} max={18} step={0.5} defaultValue={0} unit="dB" size={38} onChange={(v) => patchParams(mod.id, { midGainDb: v })} />
                    <RotaryDial label="High" value={p.highGainDb} min={-18} max={18} step={0.5} defaultValue={0} unit="dB" size={38} onChange={(v) => patchParams(mod.id, { highGainDb: v })} />
                  </div>
                );
              })()}

              {mod.type === 'filter' && (() => {
                const p = mod.params as FilterParams;
                return (
                  <div className="flex flex-col gap-2">
                    <div className="grid grid-cols-3 gap-1">
                      {(['lowpass', 'highpass', 'bandpass'] as const).map((fm) => (
                        <ToolButton
                          key={fm}
                          size="xs"
                          active={p.mode === fm}
                          onClick={() => patchParams(mod.id, { mode: fm })}
                          className="uppercase"
                        >
                          {fm === 'lowpass' ? 'LP' : fm === 'highpass' ? 'HP' : 'BP'}
                        </ToolButton>
                      ))}
                    </div>
                    <div className="flex justify-around">
                      <RotaryDial
                        label="Cutoff"
                        value={p.freqHz}
                        min={60}
                        max={18000}
                        step={50}
                        defaultValue={2400}
                        unit="Hz"
                        size={38}
                        formatValue={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${v}`)}
                        onChange={(v) => patchParams(mod.id, { freqHz: v })}
                      />
                      <RotaryDial label="Reso Q" value={p.q} min={0.1} max={18} step={0.1} defaultValue={1.2} size={38} onChange={(v) => patchParams(mod.id, { q: v })} />
                      <RotaryDial label="Mix" value={mod.mix} min={0} max={100} defaultValue={100} unit="%" size={38} onChange={(v) => patchModule(mod.id, { mix: v })} />
                    </div>
                  </div>
                );
              })()}

              {mod.type === 'reverb' && (() => {
                const p = mod.params as ReverbParams;
                return (
                  <div className="flex justify-around">
                    <RotaryDial label="Room" value={Math.round(p.roomSize * 100)} min={10} max={100} defaultValue={55} unit="%" size={38} onChange={(v) => patchParams(mod.id, { roomSize: v / 100 })} />
                    <RotaryDial label="Decay" value={p.decaySec} min={0.2} max={5.0} step={0.1} defaultValue={1.8} unit="s" size={38} onChange={(v) => patchParams(mod.id, { decaySec: v })} />
                    <RotaryDial label="Wet" value={mod.mix} min={0} max={100} defaultValue={28} unit="%" size={38} onChange={(v) => patchModule(mod.id, { mix: v })} />
                  </div>
                );
              })()}

              {mod.type === 'delay' && (() => {
                const p = mod.params as DelayParams;
                return (
                  <div className="flex justify-around">
                    <RotaryDial label="Time" value={p.timeMs} min={20} max={1000} step={10} defaultValue={220} unit="ms" size={38} onChange={(v) => patchParams(mod.id, { timeMs: v })} />
                    <RotaryDial label="Fdbk" value={p.feedback} min={0} max={85} defaultValue={38} unit="%" size={38} onChange={(v) => patchParams(mod.id, { feedback: v })} />
                    <RotaryDial label="Wet" value={mod.mix} min={0} max={100} defaultValue={25} unit="%" size={38} onChange={(v) => patchModule(mod.id, { mix: v })} />
                  </div>
                );
              })()}

              {mod.type === 'compressor' && (() => {
                const p = mod.params as CompressorParams;
                return (
                  <div className="grid grid-cols-2 gap-2 place-items-center">
                    <RotaryDial label="Thresh" value={p.thresholdDb} min={-60} max={0} defaultValue={-18} unit="dB" size={36} onChange={(v) => patchParams(mod.id, { thresholdDb: v })} />
                    <RotaryDial label="Ratio" value={p.ratio} min={1} max={20} step={0.5} defaultValue={4} unit=":1" size={36} onChange={(v) => patchParams(mod.id, { ratio: v })} />
                    <RotaryDial label="Attack" value={p.attackMs} min={1} max={200} defaultValue={12} unit="ms" size={36} onChange={(v) => patchParams(mod.id, { attackMs: v })} />
                    <RotaryDial label="Release" value={p.releaseMs} min={20} max={800} step={10} defaultValue={160} unit="ms" size={36} onChange={(v) => patchParams(mod.id, { releaseMs: v })} />
                  </div>
                );
              })()}

              {mod.type === 'distortion' && (() => {
                const p = mod.params as DistortionParams;
                return (
                  <div className="flex justify-around">
                    <RotaryDial label="Drive" value={p.drive} min={0} max={100} defaultValue={35} unit="%" size={38} onChange={(v) => patchParams(mod.id, { drive: v })} />
                    <RotaryDial label="Mix" value={mod.mix} min={0} max={100} defaultValue={40} unit="%" size={38} onChange={(v) => patchModule(mod.id, { mix: v })} />
                  </div>
                );
              })()}

              {mod.type === 'bitcrusher' && (() => {
                const p = mod.params as BitcrusherParams;
                return (
                  <div className="flex justify-around">
                    <RotaryDial label="Bits" value={p.bits} min={2} max={16} step={1} defaultValue={8} unit="b" size={38} onChange={(v) => patchParams(mod.id, { bits: v })} />
                    <RotaryDial label="Crush" value={p.downsample} min={1} max={24} step={1} defaultValue={4} unit="x" size={38} onChange={(v) => patchParams(mod.id, { downsample: v })} />
                    <RotaryDial label="Mix" value={mod.mix} min={0} max={100} defaultValue={100} unit="%" size={38} onChange={(v) => patchModule(mod.id, { mix: v })} />
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      ))}
    </aside>
  );
};
