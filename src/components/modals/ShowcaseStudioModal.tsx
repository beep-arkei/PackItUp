import React, { useEffect, useMemo, useRef, useState } from 'react';
import { downloadBlob } from '../../core/fileAdapter';
import { encodeAnimatedGif } from '../../core/gifEncoder';
import {
  SHOWCASE_ASPECT_DIMS,
  autoPickShowcaseHighlights,
  captureTurntableFrames,
  isShowcaseEligibleTexture,
  renderShowcaseCollageCanvas,
  type ShowcaseAspectPreset,
  type ShowcaseBgStyle,
} from '../../core/showcaseRenderer';
import { useResizableSplit } from '../../core/useResizableSplit';
import { useProject } from '../../state/ProjectContext';
import { PixelIcon } from '../ui/PixelIcon';
import { RotaryDial } from '../ui/RotaryDial';
import { ToggleSwitch } from '../ui/ToggleSwitch';
import { ToolButton } from '../ui/ToolButton';

export const ShowcaseStudioModal: React.FC = () => {
  const {
    activeProject,
    assets,
    readAssetData,
    updateActiveProject,
    saveAssetEdit,
    setActiveModal,
    pushToast,
  } = useProject();

  const [tab, setTab] = useState<'collage' | 'turntable'>('collage');

  // Eligible real project assets (zero fabricated textures)
  const eligibleAssets = useMemo(
    () =>
      assets
        .filter((a) => isShowcaseEligibleTexture(a.path))
        .sort((a, b) => Number(b.edited) - Number(a.edited) || a.path.localeCompare(b.path)),
    [assets]
  );

  // Mode A — Isometric Collage Card
  const [selectedPaths, setSelectedPaths] = useState<string[]>(() =>
    autoPickShowcaseHighlights(assets, 12)
  );
  const [assetQuery, setAssetQuery] = useState('');
  const [aspect, setAspect] = useState<ShowcaseAspectPreset>('16:9');
  const [bgStyle, setBgStyle] = useState<ShowcaseBgStyle>('pixel-grid');
  const [showTitleOverlay, setShowTitleOverlay] = useState(true);
  const [versionLabel, setVersionLabel] = useState('1.0.0');
  const [spacing, setSpacing] = useState(14);
  const [lightAngle, setLightAngle] = useState(45);
  const [renderingCollage, setRenderingCollage] = useState(false);
  const [collageDataUrl, setCollageDataUrl] = useState<string | null>(null);
  const collageCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Mode B — 3D Turntable Exporter
  const [turntablePath, setTurntablePath] = useState<string>(() => selectedPaths[0] ?? eligibleAssets[0]?.path ?? '');
  const [frameCount, setFrameCount] = useState<24 | 36 | 48>(36);
  const [fps, setFps] = useState(20);
  const [turntableSize, setTurntableSize] = useState<256 | 512>(256);
  const [turntableBg, setTurntableBg] = useState<'charcoal' | 'pixel-grid' | 'transparent'>('transparent');
  const [turntableFormat, setTurntableFormat] = useState<'gif' | 'webm'>('gif');
  const [capturing, setCapturing] = useState(false);
  const [captureProgress, setCaptureProgress] = useState<{ done: number; total: number } | null>(null);
  const [previewGifUrl, setPreviewGifUrl] = useState<string | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);

  const inspectorSplit = useResizableSplit({
    initial: 300,
    min: 240,
    max: 460,
    axis: 'x',
    invert: true,
    storageKey: 'packitup:split:showcase-inspector',
  });

  const filteredEligible = useMemo(() => {
    const q = assetQuery.trim().toLowerCase();
    return eligibleAssets
      .filter((a) => !q || a.path.toLowerCase().includes(q))
      .slice(0, 120);
  }, [eligibleAssets, assetQuery]);

  // Re-render collage card preview whenever inputs change
  useEffect(() => {
    if (!activeProject || tab !== 'collage') return;
    let cancelled = false;
    setRenderingCollage(true);
    void renderShowcaseCollageCanvas(readAssetData, {
      assetPaths: selectedPaths,
      aspect,
      background: bgStyle,
      showTitleOverlay,
      versionLabel,
      spacing,
      lightAngle,
      project: activeProject,
    })
      .then((canvas) => {
        if (cancelled) return;
        collageCanvasRef.current = canvas;
        setCollageDataUrl(canvas.toDataURL('image/png'));
      })
      .finally(() => {
        if (!cancelled) setRenderingCollage(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeProject, tab, selectedPaths, aspect, bgStyle, showTitleOverlay, versionLabel, spacing, lightAngle, readAssetData]);

  useEffect(() => {
    return () => {
      if (previewGifUrl) URL.revokeObjectURL(previewGifUrl);
    };
  }, [previewGifUrl]);

  if (!activeProject) return null;

  const toggleAsset = (p: string) => {
    setSelectedPaths((prev) => {
      if (prev.includes(p)) return prev.filter((x) => x !== p);
      if (prev.length >= 16) {
        pushToast('Maximum 16 assets per showcase card.', 'warning');
        return prev;
      }
      return [...prev, p];
    });
  };

  const handleExportCollagePng = async () => {
    const c = collageCanvasRef.current;
    if (!c) return;
    const blob = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/png'));
    if (!blob) return;
    const safeName = activeProject.name.replace(/[<>:"/\\|?*]/g, '_').trim() || 'showcase';
    downloadBlob(blob, `${safeName}_showcase_${aspect.replace(':', 'x')}.png`);
    pushToast(`Exported ${SHOWCASE_ASPECT_DIMS[aspect].width}×${SHOWCASE_ASPECT_DIMS[aspect].height} showcase PNG.`, 'success');
  };

  const handleSetAsPackIcon = async () => {
    const c = await renderShowcaseCollageCanvas(readAssetData, {
      assetPaths: selectedPaths,
      aspect: '1:1',
      background: bgStyle,
      showTitleOverlay,
      versionLabel,
      spacing,
      lightAngle,
      project: activeProject,
    });
    const dataUrl = c.toDataURL('image/png');
    const blob = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/png'));
    await updateActiveProject({ packIconBase64: dataUrl });
    if (blob) {
      await saveAssetEdit('pack.png', await blob.arrayBuffer(), {
        markStatus: 'completed',
        mimeType: 'image/png',
      });
    }
    pushToast('Updated pack.png icon from showcase render.', 'success');
  };

  const handleExportTurntable = async () => {
    if (!turntablePath) return;
    setCapturing(true);
    setCaptureProgress({ done: 0, total: frameCount });
    try {
      const frames = await captureTurntableFrames(readAssetData, {
        assetPath: turntablePath,
        size: turntableSize,
        frameCount,
        transparent: turntableBg === 'transparent',
        background: turntableBg,
        lightAngle,
        onProgress: (done, total) => setCaptureProgress({ done, total }),
      });

      const safeStem = (turntablePath.split('/').pop() ?? 'asset').replace(/\.png$/i, '');

      if (turntableFormat === 'gif') {
        const gifBytes = encodeAnimatedGif(frames, turntableSize, turntableSize, {
          fps,
          transparent: turntableBg === 'transparent',
          loop: 0,
        });
        const blob = new Blob([gifBytes.slice()], { type: 'image/gif' });
        if (previewGifUrl) URL.revokeObjectURL(previewGifUrl);
        setPreviewGifUrl(URL.createObjectURL(blob));
        downloadBlob(blob, `${safeStem}_turntable.gif`);
        pushToast(`Exported ${frameCount}-frame 360° GIF (${safeStem}_turntable.gif).`, 'success');
      } else {
        // WebM export via Canvas captureStream + MediaRecorder
        const c = previewCanvasRef.current;
        if (!c || typeof MediaRecorder === 'undefined') {
          pushToast('WebM recording is not supported in this environment. Use GIF instead.', 'warning');
          return;
        }
        c.width = turntableSize;
        c.height = turntableSize;
        const ctx = c.getContext('2d')!;
        const stream = c.captureStream(fps);
        const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
          ? 'video/webm;codecs=vp9'
          : 'video/webm';
        const recorder = new MediaRecorder(stream, { mimeType: mime });
        const chunks: BlobPart[] = [];
        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) chunks.push(ev.data);
        };
        const donePromise = new Promise<Blob>((resolve) => {
          recorder.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' }));
        });
        recorder.start();
        const frameDelayMs = Math.max(16, Math.round(1000 / fps));
        for (const f of frames) {
          ctx.putImageData(new ImageData(new Uint8ClampedArray(f.buffer as ArrayBuffer), turntableSize, turntableSize), 0, 0);
          await new Promise((r) => setTimeout(r, frameDelayMs));
        }
        recorder.stop();
        const webmBlob = await donePromise;
        downloadBlob(webmBlob, `${safeStem}_turntable.webm`);
        pushToast(`Exported ${safeStem}_turntable.webm.`, 'success');
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Turntable capture failed.', 'error');
    } finally {
      setCapturing(false);
      setCaptureProgress(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75">
      <div className="w-[1060px] max-w-[96vw] h-[720px] max-h-[92vh] bg-[#18181b] border border-[#2e2e33] rounded-[2px] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="h-10 px-4 shrink-0 flex items-center justify-between bg-[#121214] border-b border-[#2e2e33]">
          <h2 className="text-xs font-semibold text-[#f4f4f5]">Showcase Studio — Cards &amp; 3D Turntables</h2>
          <ToolButton variant="ghost" size="xs" onClick={() => setActiveModal(null)}>
            <PixelIcon name="close" size={16} />
          </ToolButton>
        </div>

        {/* Mode Tabs */}
        <div className="h-8 shrink-0 flex items-center bg-[#141417] border-b border-[#2e2e33] px-2 gap-1">
          <button
            type="button"
            onClick={() => setTab('collage')}
            className={`h-full px-3 text-[11px] font-medium border-b-2 cursor-pointer ${
              tab === 'collage'
                ? 'border-[var(--accent)] text-[#f4f4f5]'
                : 'border-transparent text-[#a1a1aa] hover:text-[#f4f4f5]'
            }`}
          >
            Isometric Collage Card (PNG)
          </button>
          <button
            type="button"
            onClick={() => setTab('turntable')}
            className={`h-full px-3 text-[11px] font-medium border-b-2 cursor-pointer ${
              tab === 'turntable'
                ? 'border-[var(--accent)] text-[#f4f4f5]'
                : 'border-transparent text-[#a1a1aa] hover:text-[#f4f4f5]'
            }`}
          >
            3D Turntable (GIF / WebM)
          </button>
        </div>

        {/* Main Split */}
        <div className="flex-1 min-h-0 flex overflow-hidden">
          {/* Center Live Preview */}
          <div className="flex-1 min-w-0 min-h-0 p-4 flex flex-col items-center justify-center bg-[#0e0e10] overflow-auto gap-3">
            {eligibleAssets.length === 0 ? (
              <div className="max-w-sm text-center text-xs text-[#71717a] leading-relaxed">
                No textures loaded yet. Load a Minecraft <span className="font-mono-tech">.jar</span> or edit textures first — Showcase Studio renders strictly from your real project assets.
              </div>
            ) : tab === 'collage' ? (
              <>
                <div className="relative max-w-full max-h-full checkerboard border border-[#2e2e33] flex items-center justify-center overflow-hidden">
                  {collageDataUrl ? (
                    <img
                      src={collageDataUrl}
                      alt="Showcase Collage Preview"
                      className="max-w-full max-h-[540px] object-contain block"
                    />
                  ) : (
                    <div className="w-[480px] h-[270px] flex items-center justify-center text-xs font-mono-tech text-[#71717a]">
                      Select assets to render collage...
                    </div>
                  )}
                  {renderingCollage && (
                    <span className="absolute top-2 right-2 px-2 py-0.5 bg-[#121214]/90 border border-[#2e2e33] font-mono-tech text-[10px] text-[var(--accent)]">
                      Rendering...
                    </span>
                  )}
                </div>
                <span className="font-mono-tech text-[10px] text-[#71717a]">
                  {SHOWCASE_ASPECT_DIMS[aspect].width}×{SHOWCASE_ASPECT_DIMS[aspect].height} · {selectedPaths.length}/16 assets selected
                </span>
              </>
            ) : (
              <div className="flex flex-col items-center gap-3">
                <div className="w-[320px] h-[320px] checkerboard border border-[#2e2e33] flex items-center justify-center overflow-hidden">
                  {previewGifUrl ? (
                    <img src={previewGifUrl} alt="Turntable GIF Preview" className="w-full h-full object-contain pixelated" />
                  ) : (
                    <canvas ref={previewCanvasRef} className="w-full h-full object-contain pixelated" />
                  )}
                </div>
                {captureProgress ? (
                  <div className="w-[320px] flex flex-col gap-1">
                    <div className="h-2 w-full bg-[#18181b] border border-[#2e2e33] overflow-hidden">
                      <div
                        className="h-full bg-[var(--accent)]"
                        style={{ width: `${Math.round((captureProgress.done / Math.max(1, captureProgress.total)) * 100)}%` }}
                      />
                    </div>
                    <span className="font-mono-tech text-[10px] text-center text-[#a1a1aa]">
                      Capturing frame {captureProgress.done}/{captureProgress.total}...
                    </span>
                  </div>
                ) : (
                  <span className="font-mono-tech text-[10px] text-[#71717a]">
                    {turntablePath ? turntablePath.split('/').pop() : 'Select an asset'} · {frameCount} frames @ {fps} FPS · {turntableSize}px
                  </span>
                )}
              </div>
            )}
          </div>

          <div
            onPointerDown={inspectorSplit.handlePointerDown}
            data-dragging={inspectorSplit.dragging}
            className="dock-splitter-col"
          />

          {/* Right Resizable Inspector */}
          <aside
            style={{ width: inspectorSplit.size }}
            className="shrink-0 h-full overflow-y-auto overflow-x-hidden p-3 bg-[#18181b] border-l border-[#2e2e33] flex flex-col gap-3.5"
          >
            {tab === 'collage' ? (
              <>
                <section className="flex flex-col gap-2 pb-3 border-b border-[#2e2e33]">
                  <span className="inspector-heading">Card Settings</span>
                  <select
                    value={aspect}
                    onChange={(e) => setAspect(e.target.value as ShowcaseAspectPreset)}
                    className="h-7 px-2 text-[11px] bg-[#121214] border border-[#2e2e33] rounded-[2px]"
                  >
                    {(Object.keys(SHOWCASE_ASPECT_DIMS) as ShowcaseAspectPreset[]).map((k) => (
                      <option key={k} value={k}>
                        {SHOWCASE_ASPECT_DIMS[k].label}
                      </option>
                    ))}
                  </select>

                  <select
                    value={bgStyle}
                    onChange={(e) => setBgStyle(e.target.value as ShowcaseBgStyle)}
                    className="h-7 px-2 text-[11px] bg-[#121214] border border-[#2e2e33] rounded-[2px]"
                  >
                    <option value="pixel-grid">Subtle Pixel Grid</option>
                    <option value="charcoal">Solid Charcoal</option>
                    <option value="transparent">Transparent PNG</option>
                    <option value="panorama">Pack Panorama Blur</option>
                  </select>

                  <ToggleSwitch
                    checked={showTitleOverlay}
                    onChange={setShowTitleOverlay}
                    label="Show pack title & version badge"
                  />
                  {showTitleOverlay && (
                    <input
                      type="text"
                      value={versionLabel}
                      onChange={(e) => setVersionLabel(e.target.value)}
                      placeholder="Version (e.g. 1.0.0)"
                      className="h-6 px-2 font-mono-tech text-[11px] bg-[#121214] border border-[#2e2e33] rounded-[2px]"
                    />
                  )}

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <label className="flex-1 flex flex-col gap-1 font-mono-tech text-[9px] text-[#71717a]">
                      <span>SPACING ({spacing}px)</span>
                      <input
                        type="range"
                        min={0}
                        max={48}
                        value={spacing}
                        onChange={(e) => setSpacing(Number(e.target.value))}
                        className="studio-slider w-full"
                      />
                    </label>
                    <RotaryDial
                      label="Light"
                      value={lightAngle}
                      min={0}
                      max={360}
                      defaultValue={45}
                      unit="°"
                      size={36}
                      onChange={setLightAngle}
                    />
                  </div>
                </section>

                <section className="flex-1 min-h-0 flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="inspector-heading">Assets ({selectedPaths.length}/16)</span>
                    <ToolButton
                      size="xs"
                      onClick={() => setSelectedPaths(autoPickShowcaseHighlights(assets, 16))}
                    >
                      Auto-Pick
                    </ToolButton>
                  </div>
                  <input
                    type="text"
                    value={assetQuery}
                    onChange={(e) => setAssetQuery(e.target.value)}
                    placeholder="Filter assets..."
                    className="h-6 px-2 text-[11px] bg-[#121214] border border-[#2e2e33] rounded-[2px]"
                  />
                  <div className="max-h-[210px] overflow-y-auto border border-[#2e2e33] bg-[#121214] rounded-[2px] p-1 flex flex-col gap-0.5">
                    {filteredEligible.map((a) => {
                      const checked = selectedPaths.includes(a.path);
                      return (
                        <button
                          key={a.path}
                          type="button"
                          onClick={() => toggleAsset(a.path)}
                          className={`px-2 py-1 flex items-center justify-between gap-2 text-left font-mono-tech text-[10px] rounded-[2px] cursor-pointer ${
                            checked
                              ? 'bg-[var(--accent-muted)] text-[var(--accent)]'
                              : 'text-[#a1a1aa] hover:bg-[#222226]'
                          }`}
                        >
                          <span className="truncate">{a.path.split('/').pop()}</span>
                          {a.edited && <span className="text-[8px] text-[#3ea66b] shrink-0">EDIT</span>}
                        </button>
                      );
                    })}
                  </div>
                </section>
              </>
            ) : (
              <section className="flex flex-col gap-3">
                <span className="inspector-heading">Turntable Settings</span>
                <label className="flex flex-col gap-1 text-[10px] font-mono-tech text-[#a1a1aa]">
                  <span>ASSET</span>
                  <select
                    value={turntablePath}
                    onChange={(e) => {
                      setTurntablePath(e.target.value);
                      setPreviewGifUrl(null);
                    }}
                    className="h-7 px-2 text-[10px] font-mono-tech bg-[#121214] border border-[#2e2e33] rounded-[2px]"
                  >
                    {eligibleAssets.slice(0, 300).map((a) => (
                      <option key={a.path} value={a.path}>
                        {a.edited ? '★ ' : ''}{a.path.replace(/^assets\/minecraft\/textures\//, '')}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <label className="flex flex-col gap-1 text-[10px] font-mono-tech text-[#a1a1aa]">
                    <span>FRAMES</span>
                    <select
                      value={frameCount}
                      onChange={(e) => setFrameCount(Number(e.target.value) as 24 | 36 | 48)}
                      className="h-7 px-2 bg-[#121214] border border-[#2e2e33] rounded-[2px]"
                    >
                      <option value={24}>24 frames</option>
                      <option value={36}>36 frames</option>
                      <option value={48}>48 frames</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 text-[10px] font-mono-tech text-[#a1a1aa]">
                    <span>RESOLUTION</span>
                    <select
                      value={turntableSize}
                      onChange={(e) => setTurntableSize(Number(e.target.value) as 256 | 512)}
                      className="h-7 px-2 bg-[#121214] border border-[#2e2e33] rounded-[2px]"
                    >
                      <option value={256}>256×256</option>
                      <option value={512}>512×512</option>
                    </select>
                  </label>
                </div>

                <label className="flex flex-col gap-1 text-[10px] font-mono-tech text-[#a1a1aa]">
                  <span>FPS ({fps})</span>
                  <input
                    type="range"
                    min={15}
                    max={30}
                    value={fps}
                    onChange={(e) => setFps(Number(e.target.value))}
                    className="studio-slider w-full"
                  />
                </label>

                <label className="flex flex-col gap-1 text-[10px] font-mono-tech text-[#a1a1aa]">
                  <span>BACKGROUND</span>
                  <select
                    value={turntableBg}
                    onChange={(e) => setTurntableBg(e.target.value as 'charcoal' | 'pixel-grid' | 'transparent')}
                    className="h-7 px-2 bg-[#121214] border border-[#2e2e33] rounded-[2px]"
                  >
                    <option value="transparent">Transparent</option>
                    <option value="charcoal">Solid Charcoal</option>
                    <option value="pixel-grid">Subtle Pixel Grid</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1 text-[10px] font-mono-tech text-[#a1a1aa]">
                  <span>FORMAT</span>
                  <select
                    value={turntableFormat}
                    onChange={(e) => setTurntableFormat(e.target.value as 'gif' | 'webm')}
                    className="h-7 px-2 bg-[#121214] border border-[#2e2e33] rounded-[2px]"
                  >
                    <option value="gif">Animated GIF (.gif)</option>
                    <option value="webm">WebM Video (.webm)</option>
                  </select>
                </label>

                <div className="flex justify-center pt-2">
                  <RotaryDial
                    label="Light"
                    value={lightAngle}
                    min={0}
                    max={360}
                    defaultValue={45}
                    unit="°"
                    size={42}
                    onChange={setLightAngle}
                  />
                </div>
              </section>
            )}
          </aside>
        </div>

        {/* Footer */}
        <div className="h-12 px-4 shrink-0 flex items-center justify-between gap-2 bg-[#121214] border-t border-[#2e2e33]">
          <ToolButton size="md" variant="ghost" onClick={() => setActiveModal(null)}>
            Close
          </ToolButton>

          {tab === 'collage' ? (
            <div className="flex items-center gap-2">
              <ToolButton
                size="md"
                disabled={selectedPaths.length === 0 || renderingCollage}
                onClick={() => void handleSetAsPackIcon()}
              >
                <PixelIcon name="image" size={16} />
                Set as pack.png Icon
              </ToolButton>
              <ToolButton
                size="md"
                variant="primary"
                disabled={!collageDataUrl || renderingCollage}
                onClick={() => void handleExportCollagePng()}
              >
                <PixelIcon name="download" size={16} />
                Export PNG
              </ToolButton>
            </div>
          ) : (
            <ToolButton
              size="md"
              variant="primary"
              disabled={!turntablePath || capturing}
              onClick={() => void handleExportTurntable()}
            >
              <PixelIcon name="film" size={16} />
              {capturing ? 'Capturing...' : `Export 360° ${turntableFormat.toUpperCase()}`}
            </ToolButton>
          )}
        </div>
      </div>
    </div>
  );
};
