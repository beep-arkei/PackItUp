import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ToggleSwitch } from '../../ui/ToggleSwitch';
import { ToolButton } from '../../ui/ToolButton';
import { PixelIcon } from '../../ui/PixelIcon';

export type RecordInsertMode = 'new-track' | 'replace' | 'insert';

interface MicRecorderDockProps {
  hasExistingTrack: boolean;
  onCaptureComplete: (buffer: AudioBuffer, mode: RecordInsertMode) => void;
  onClose: () => void;
}

const VU_SEGMENTS = 24;

export const MicRecorderDock: React.FC<MicRecorderDockProps> = ({
  hasExistingTrack,
  onCaptureComplete,
  onClose,
}) => {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [liveNoiseCancel, setLiveNoiseCancel] = useState(true);
  const [countdownEnabled, setCountdownEnabled] = useState(true);
  const [insertMode, setInsertMode] = useState<RecordInsertMode>(
    hasExistingTrack ? 'new-track' : 'replace'
  );

  const [state, setState] = useState<'idle' | 'countdown' | 'recording' | 'paused'>('idle');
  const [countdownVal, setCountdownVal] = useState(3);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [vuLevel, setVuLevel] = useState(0);
  const [clipping, setClipping] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const meterRafRef = useRef(0);
  const timerRef = useRef(0);
  const countdownRef = useRef(0);
  const clipTimerRef = useRef(0);

  const stopStream = useCallback(() => {
    cancelAnimationFrame(meterRafRef.current);
    window.clearInterval(timerRef.current);
    window.clearInterval(countdownRef.current);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    analyserRef.current = null;
    setVuLevel(0);
  }, []);

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) {
      setError('Microphone API is unavailable in this environment.');
      return;
    }
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const inputs = list.filter((d) => d.kind === 'audioinput');
      setDevices(inputs);
      if (inputs.length > 0 && !selectedDeviceId) {
        setSelectedDeviceId(inputs[0].deviceId);
      }
      if (inputs.length === 0) {
        setError('No microphone input device detected.');
      } else {
        setError(null);
      }
    } catch {
      setError('Could not list audio input devices.');
    }
  }, [selectedDeviceId]);

  useEffect(() => {
    void refreshDevices();
    return () => {
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      stopStream();
      window.clearTimeout(clipTimerRef.current);
    };
  }, [refreshDevices, stopStream]);

  const startMeterLoop = useCallback((stream: MediaStream) => {
    const ctx = audioCtxRef.current ?? new AudioContext();
    audioCtxRef.current = ctx;
    if (ctx.state === 'suspended') void ctx.resume();
    const src = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    src.connect(analyser);
    analyserRef.current = analyser;
    const data = new Uint8Array(analyser.fftSize);

    const tick = () => {
      if (!analyserRef.current) return;
      analyserRef.current.getByteTimeDomainData(data);
      let peak = 0;
      for (let i = 0; i < data.length; i++) {
        const amp = Math.abs(data[i] - 128) / 128;
        if (amp > peak) peak = amp;
      }
      setVuLevel(Math.min(1, peak * 1.4));
      if (peak >= 0.96) {
        setClipping(true);
        window.clearTimeout(clipTimerRef.current);
        clipTimerRef.current = window.setTimeout(() => setClipping(false), 1200);
      }
      meterRafRef.current = requestAnimationFrame(tick);
    };
    meterRafRef.current = requestAnimationFrame(tick);
  }, []);

  const beginCapture = useCallback(async () => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Microphone recording is not supported in this browser.');
      return;
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: selectedDeviceId ? { exact: selectedDeviceId } : undefined,
          noiseSuppression: liveNoiseCancel,
          echoCancellation: liveNoiseCancel,
          autoGainControl: false,
        },
      });
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setError('Microphone permission denied. Enable mic access in OS/browser settings.');
      } else if (name === 'NotFoundError') {
        setError('Selected microphone was not found.');
      } else {
        setError(err instanceof Error ? err.message : 'Unable to open microphone.');
      }
      return;
    }

    streamRef.current = stream;
    void refreshDevices();
    startMeterLoop(stream);

    const launchRecorder = () => {
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/ogg;codecs=opus')
          ? 'audio/ogg;codecs=opus'
          : '';
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        stopStream();
        setState('idle');
        setElapsedSec(0);
        if (blob.size === 0) return;
        try {
          const buf = await blob.arrayBuffer();
          const ctx = audioCtxRef.current ?? new AudioContext();
          audioCtxRef.current = ctx;
          const decoded = await ctx.decodeAudioData(buf.slice(0));
          onCaptureComplete(decoded, insertMode);
        } catch {
          setError('Recorded audio could not be decoded.');
        }
      };

      recorderRef.current = recorder;
      recorder.start(100);
      setElapsedSec(0);
      setState('recording');
      timerRef.current = window.setInterval(() => {
        setElapsedSec((prev) => prev + 0.1);
      }, 100);
    };

    if (countdownEnabled) {
      setState('countdown');
      setCountdownVal(3);
      let remaining = 3;
      countdownRef.current = window.setInterval(() => {
        remaining -= 1;
        if (remaining <= 0) {
          window.clearInterval(countdownRef.current);
          launchRecorder();
        } else {
          setCountdownVal(remaining);
        }
      }, 1000);
    } else {
      launchRecorder();
    }
  }, [
    selectedDeviceId,
    liveNoiseCancel,
    countdownEnabled,
    insertMode,
    refreshDevices,
    startMeterLoop,
    stopStream,
    onCaptureComplete,
  ]);

  const togglePause = () => {
    const rec = recorderRef.current;
    if (!rec) return;
    if (rec.state === 'recording') {
      rec.pause();
      window.clearInterval(timerRef.current);
      setState('paused');
    } else if (rec.state === 'paused') {
      rec.resume();
      timerRef.current = window.setInterval(() => {
        setElapsedSec((prev) => prev + 0.1);
      }, 100);
      setState('recording');
    }
  };

  const stopCapture = () => {
    if (state === 'countdown') {
      stopStream();
      setState('idle');
      return;
    }
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    } else {
      stopStream();
      setState('idle');
    }
  };

  const litSegments = Math.round(vuLevel * VU_SEGMENTS);

  return (
    <div className="px-3 py-2.5 shrink-0 bg-[#18181b] border-b border-[#2e2e33] flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Device selector */}
        <div className="flex items-center gap-1.5 min-w-0">
          <PixelIcon name="mic" size={16} className="text-[var(--accent)]" />
          <select
            value={selectedDeviceId}
            disabled={state !== 'idle'}
            onChange={(e) => setSelectedDeviceId(e.target.value)}
            className="h-7 px-2 text-[11px] bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px] max-w-[210px] truncate"
          >
            {devices.length === 0 ? (
              <option value="">No microphone found</option>
            ) : (
              devices.map((d, i) => (
                <option key={d.deviceId || i} value={d.deviceId}>
                  {d.label || `Microphone ${i + 1}`}
                </option>
              ))
            )}
          </select>
          <ToolButton
            size="xs"
            variant="ghost"
            title="Refresh microphones"
            disabled={state !== 'idle'}
            onClick={() => void refreshDevices()}
          >
            <PixelIcon name="refresh" size={16} />
          </ToolButton>
        </div>

        {/* Options */}
        <div className="flex flex-wrap items-center gap-4">
          <ToggleSwitch
            checked={liveNoiseCancel}
            disabled={state !== 'idle'}
            onChange={setLiveNoiseCancel}
            label="Live Noise Cancelling"
          />
          <ToggleSwitch
            checked={countdownEnabled}
            disabled={state !== 'idle'}
            onChange={setCountdownEnabled}
            label="3-2-1"
          />
          {hasExistingTrack && (
            <div className="flex items-center gap-1">
              <ToolButton
                size="xs"
                active={insertMode === 'new-track'}
                disabled={state !== 'idle'}
                onClick={() => setInsertMode('new-track')}
              >
                New Track
              </ToolButton>
              <ToolButton
                size="xs"
                active={insertMode === 'insert'}
                disabled={state !== 'idle'}
                onClick={() => setInsertMode('insert')}
              >
                Insert at Playhead
              </ToolButton>
              <ToolButton
                size="xs"
                active={insertMode === 'replace'}
                disabled={state !== 'idle'}
                onClick={() => setInsertMode('replace')}
              >
                Replace
              </ToolButton>
            </div>
          )}
        </div>

        {/* Transport */}
        <div className="flex items-center gap-1.5">
          {state === 'idle' ? (
            <ToolButton size="xs" variant="primary" onClick={() => void beginCapture()}>
              <PixelIcon name="mic" size={16} />
              Record
            </ToolButton>
          ) : state === 'countdown' ? (
            <>
              <span className="font-mono-tech text-xs font-bold text-[var(--accent)] px-2">
                {countdownVal}
              </span>
              <ToolButton size="xs" variant="danger" onClick={stopCapture}>
                Cancel
              </ToolButton>
            </>
          ) : (
            <>
              <span className="font-mono-tech text-[11px] text-[var(--danger)] px-1">
                {state === 'paused' ? 'PAUSED' : 'REC'} {elapsedSec.toFixed(1)}s
              </span>
              <ToolButton size="xs" onClick={togglePause}>
                <PixelIcon name={state === 'paused' ? 'play' : 'pause'} size={16} />
                {state === 'paused' ? 'Resume' : 'Pause'}
              </ToolButton>
              <ToolButton size="xs" variant="danger" onClick={stopCapture}>
                <PixelIcon name="stop" size={16} />
                Stop
              </ToolButton>
            </>
          )}
          <ToolButton size="xs" variant="ghost" onClick={onClose} title="Close recorder">
            <PixelIcon name="close" size={16} />
          </ToolButton>
        </div>
      </div>

      {/* Segmented Pixel-Bar VU Meter */}
      <div className="flex items-center gap-2">
        <span className="font-mono-tech text-[9px] text-[var(--text-muted)] w-6">VU</span>
        <div className="flex-1 h-3 flex items-center gap-[2px] px-1 bg-[var(--bg-canvas)] border border-[var(--border)]">
          {Array.from({ length: VU_SEGMENTS }, (_, i) => {
            const lit = i < litSegments;
            let color = 'var(--bg-elevated)';
            if (lit) {
              if (i >= 20) color = 'var(--danger)';
              else if (i >= 15) color = 'var(--accent)';
              else color = 'var(--status-completed)';
            }
            return (
              <span
                key={i}
                className="flex-1 h-1.5"
                style={{ backgroundColor: color }}
              />
            );
          })}
        </div>
        <span
          className={`font-mono-tech text-[9px] px-1.5 py-0.5 border rounded-[2px] w-11 text-center ${
            clipping
              ? 'bg-[var(--danger-muted)] border-[var(--danger)] text-[var(--danger)]'
              : 'bg-[var(--bg-canvas)] border-[var(--border)] text-[var(--text-muted)]'
          }`}
        >
          CLIP
        </span>
      </div>

      {error && (
        <div className="px-2.5 py-1.5 bg-[var(--danger-muted)] border border-[var(--danger)]/50 text-[11px] text-[var(--danger)] flex items-center gap-2">
          <PixelIcon name="alert" size={16} />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
};
