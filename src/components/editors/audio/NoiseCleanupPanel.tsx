import React from 'react';
import { RotaryDial } from '../../ui/RotaryDial';
import { ToggleSwitch } from '../../ui/ToggleSwitch';
import { ToolButton } from '../../ui/ToolButton';
import { PixelIcon } from '../../ui/PixelIcon';
import type { NoiseCleanupSettings, NoiseProfile } from './audioCleanupDsp';

interface NoiseCleanupPanelProps {
  settings: NoiseCleanupSettings;
  noiseProfile: NoiseProfile | null;
  hasNoiseSelection: boolean;
  bypassCleanup: boolean;
  rendering: boolean;
  onChange: (patch: Partial<NoiseCleanupSettings>) => void;
  onCaptureNoisePrint: () => void;
  onToggleBypass: (bypass: boolean) => void;
  onApply: () => void;
  onReset: () => void;
}

export const NoiseCleanupPanel: React.FC<NoiseCleanupPanelProps> = ({
  settings,
  noiseProfile,
  hasNoiseSelection,
  bypassCleanup,
  rendering,
  onChange,
  onCaptureNoisePrint,
  onToggleBypass,
  onApply,
  onReset,
}) => {
  return (
    <aside className="w-[272px] shrink-0 h-full overflow-auto bg-[var(--bg-panel)] border-l border-[var(--border)] p-3 flex flex-col gap-3 divide-y divide-[var(--border)]">
      <div className="flex items-center justify-between">
        <span className="inspector-heading">Noise Cleanup</span>
        <ToolButton size="xs" variant="ghost" onClick={onReset}>
          Reset
        </ToolButton>
      </div>

      {/* Spectral Noise Reduction */}
      <div className="pt-3 flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium text-[var(--text-primary)]">
            Spectral Reduction
          </span>
          <ToggleSwitch
            checked={settings.spectralEnabled}
            onChange={(v) => onChange({ spectralEnabled: v })}
          />
        </div>
        <ToolButton size="xs" onClick={onCaptureNoisePrint} className="w-full">
          <PixelIcon name="waveform" size={16} />
          {hasNoiseSelection ? 'Capture Noise Print (Selection)' : 'Capture Noise Print (Auto 250ms)'}
        </ToolButton>
        <div className="font-mono-tech text-[10px] text-[var(--text-muted)]">
          {noiseProfile
            ? `Profile: ${noiseProfile.startSec.toFixed(2)}s–${noiseProfile.endSec.toFixed(2)}s (${noiseProfile.rmsDb.toFixed(1)} dB)`
            : 'Shift+drag waveform or auto-detect quietest 250ms.'}
        </div>
        <div className="flex justify-center">
          <RotaryDial
            label="Strength"
            value={settings.spectralStrength}
            min={0}
            max={100}
            step={1}
            defaultValue={45}
            unit="%"
            size={46}
            disabled={!settings.spectralEnabled || !noiseProfile}
            onChange={(v) => onChange({ spectralStrength: v })}
          />
        </div>
      </div>

      {/* Adaptive Noise Gate */}
      <div className="pt-3 flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium text-[var(--text-primary)]">
            Adaptive Noise Gate
          </span>
          <ToggleSwitch
            checked={settings.gateEnabled}
            onChange={(v) => onChange({ gateEnabled: v })}
          />
        </div>
        <div className="flex justify-around">
          <RotaryDial
            label="Thresh"
            value={settings.gateThresholdDb}
            min={-80}
            max={-10}
            step={1}
            defaultValue={-48}
            unit="dB"
            size={42}
            disabled={!settings.gateEnabled}
            onChange={(v) => onChange({ gateThresholdDb: v })}
          />
          <RotaryDial
            label="Release"
            value={settings.gateReleaseMs}
            min={20}
            max={500}
            step={10}
            defaultValue={120}
            unit="ms"
            size={42}
            disabled={!settings.gateEnabled}
            onChange={(v) => onChange({ gateReleaseMs: v })}
          />
        </div>
      </div>

      {/* De-Rumble & De-Hiss Filters */}
      <div className="pt-3 flex flex-col gap-2">
        <span className="text-[11px] font-medium text-[var(--text-primary)]">
          De-Rumble & De-Hiss
        </span>
        <div className="grid grid-cols-2 gap-2">
          <div className="flex flex-col items-center gap-1.5">
            <ToggleSwitch
              checked={settings.highPassEnabled}
              onChange={(v) => onChange({ highPassEnabled: v })}
              label="HPF"
            />
            <RotaryDial
              label="Low Cut"
              value={settings.highPassHz}
              min={20}
              max={250}
              step={5}
              defaultValue={80}
              unit="Hz"
              size={40}
              disabled={!settings.highPassEnabled}
              onChange={(v) => onChange({ highPassHz: v })}
            />
          </div>
          <div className="flex flex-col items-center gap-1.5">
            <ToggleSwitch
              checked={settings.lowPassEnabled}
              onChange={(v) => onChange({ lowPassEnabled: v })}
              label="LPF"
            />
            <RotaryDial
              label="De-Hiss"
              value={settings.lowPassHz}
              min={4000}
              max={20000}
              step={250}
              defaultValue={14000}
              unit="Hz"
              size={40}
              disabled={!settings.lowPassEnabled}
              formatValue={(v) => `${(v / 1000).toFixed(1)}k`}
              onChange={(v) => onChange({ lowPassHz: v })}
            />
          </div>
        </div>
      </div>

      {/* Normalize & A/B Bypass */}
      <div className="pt-3 flex flex-col gap-2.5">
        <ToggleSwitch
          checked={settings.normalizePeak}
          onChange={(v) => onChange({ normalizePeak: v })}
          label="Auto-Normalize Peak (-1 dB)"
        />
        <ToggleSwitch
          checked={bypassCleanup}
          onChange={onToggleBypass}
          label="Bypass Cleanup (Original A/B)"
        />
        <div className="font-mono-tech text-[10px] text-[var(--text-muted)]">
          Listening: {bypassCleanup ? 'ORIGINAL' : 'CLEANED PREVIEW'}
        </div>
        <ToolButton
          variant="primary"
          size="md"
          disabled={rendering}
          onClick={onApply}
          className="w-full"
        >
          <PixelIcon name="check" size={16} />
          {rendering ? 'Cleaning...' : 'Apply Cleanup'}
        </ToolButton>
      </div>
    </aside>
  );
};
