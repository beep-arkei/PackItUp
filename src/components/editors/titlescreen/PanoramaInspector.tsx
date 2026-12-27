import React, { useRef, useState } from 'react';
import { PANORAMA_FACES } from '../../../core/titleScreen';
import {
  rotateRgba90CW,
  slicePanoramaToCubemap,
  type PanoramaSliceMode,
  type RgbaImage,
} from '../../../core/panoramaSlicer';
import { decodePngRgba, encodePngRgba } from '../../../core/pngCodec';
import { useProject } from '../../../state/ProjectContext';
import { useMediaBin } from '../../../state/MediaBinContext';
import { hasMediaBinDrag, parseMediaBinDrag } from '../../../core/mediaBin';
import { ToolButton } from '../../ui/ToolButton';
import { PixelIcon } from '../../ui/PixelIcon';
import { RotaryDial } from '../../ui/RotaryDial';
import { PrecisionSlider } from '../../ui/PrecisionSlider';
import { ToggleSwitch } from '../../ui/ToggleSwitch';

interface PanoramaInspectorProps {
  panoramaUrls: (string | null)[];
  panoramaDims: ({ width: number; height: number } | null)[];
  onAssetsUpdated: () => void;
  onOpenCloneModal: (targetPath: string) => void;
}

const FACE_SIZES = [512, 1024, 2048] as const;

async function decodeFileToRgba(file: File): Promise<RgbaImage> {
  const buf = await file.arrayBuffer();
  if (file.type === 'image/png' || file.name.toLowerCase().endsWith('.png')) {
    const decoded = await decodePngRgba(buf);
    if (decoded) return { width: decoded.width, height: decoded.height, data: decoded.data };
  }
  const url = URL.createObjectURL(new Blob([buf], { type: file.type || 'image/png' }));
  try {
    const img = new Image();
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error('Could not decode image'));
      img.src = url;
    });
    const c = document.createElement('canvas');
    c.width = img.naturalWidth || 1;
    c.height = img.naturalHeight || 1;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    const id = ctx.getImageData(0, 0, c.width, c.height);
    return { width: c.width, height: c.height, data: new Uint8ClampedArray(id.data) };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export const PanoramaInspector: React.FC<PanoramaInspectorProps> = ({
  panoramaUrls,
  panoramaDims,
  onAssetsUpdated,
  onOpenCloneModal,
}) => {
  const {
    assets,
    readAssetData,
    saveAssetEdit,
    resetAssetToVanilla,
    setActivePath,
    pushToast,
  } = useProject();
  const { getItemById, resolveItemBytes } = useMediaBin();

  const [mode, setMode] = useState<PanoramaSliceMode>('equirectangular');
  const [faceSize, setFaceSize] = useState<(typeof FACE_SIZES)[number]>(512);
  const [yawDeg, setYawDeg] = useState(0);
  const [mirrorEdges, setMirrorEdges] = useState(true);
  const [blurRadius, setBlurRadius] = useState(0);
  const [vignetteStrength, setVignetteStrength] = useState(0);
  const [sourceImage, setSourceImage] = useState<{ name: string; rgba: RgbaImage } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [slicingProgress, setSlicingProgress] = useState<{ current: number; total: number } | null>(null);

  const sourceInputRef = useRef<HTMLInputElement>(null);
  const faceInputRef = useRef<HTMLInputElement>(null);
  const pendingFacePathRef = useRef<string | null>(null);

  const loadSourceFile = async (file: File) => {
    try {
      const rgba = await decodeFileToRgba(file);
      setSourceImage({ name: file.name, rgba });
      const aspect = rgba.width / Math.max(1, rgba.height);
      if (aspect < 1.8 || aspect > 2.2) {
        setMode('wide-photo');
      }
      pushToast(`Loaded ${file.name} (${rgba.width}×${rgba.height}).`, 'info');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to load source image', 'error');
    }
  };

  const handleSliceAndApply = async () => {
    if (!sourceImage || slicingProgress) return;
    setSlicingProgress({ current: 0, total: 6 });
    try {
      // Allow UI to paint progress bar before heavy pixel projection
      await new Promise((r) => requestAnimationFrame(r));
      const faces = slicePanoramaToCubemap(sourceImage.rgba, {
        mode,
        faceSize,
        yawDeg,
        mirrorEdges,
        blurRadius,
        vignetteStrength,
      });

      for (let i = 0; i < 6; i++) {
        const pngBuf = await encodePngRgba(faces[i].width, faces[i].height, faces[i].data);
        await saveAssetEdit(PANORAMA_FACES[i].path, pngBuf, {
          markStatus: 'completed',
          mimeType: 'image/png',
        });
        setSlicingProgress({ current: i + 1, total: 6 });
      }
      onAssetsUpdated();
      pushToast(`Sliced & applied all 6 panorama faces (${faceSize}×${faceSize}).`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Panorama slicing failed', 'error');
    } finally {
      setSlicingProgress(null);
    }
  };

  const handleReplaceSingleFace = async (file: File) => {
    const facePath = pendingFacePathRef.current;
    pendingFacePathRef.current = null;
    if (!facePath) return;
    try {
      const rgba = await decodeFileToRgba(file);
      const pngBuf = await encodePngRgba(rgba.width, rgba.height, rgba.data);
      await saveAssetEdit(facePath, pngBuf, { markStatus: 'wip', mimeType: 'image/png' });
      onAssetsUpdated();
      pushToast(`Replaced ${facePath.split('/').pop()}.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to replace panorama face', 'error');
    }
  };

  const handleRotateFace90 = async (facePath: string) => {
    const bin = await readAssetData(facePath);
    if (!bin) {
      pushToast(`${facePath.split('/').pop()} is not loaded.`, 'warning');
      return;
    }
    const decoded = await decodePngRgba(bin.data);
    if (!decoded) {
      pushToast('Could not decode PNG for rotation.', 'error');
      return;
    }
    const rotated = rotateRgba90CW({ width: decoded.width, height: decoded.height, data: decoded.data });
    const outBuf = await encodePngRgba(rotated.width, rotated.height, rotated.data);
    await saveAssetEdit(facePath, outBuf, { markStatus: 'wip', mimeType: 'image/png' });
    onAssetsUpdated();
    pushToast(`Rotated ${facePath.split('/').pop()} 90° CW.`, 'success');
  };

  return (
    <div className="flex-1 min-h-0 overflow-auto p-3 flex flex-col gap-4">
      <input
        ref={sourceInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void loadSourceFile(f);
        }}
      />
      <input
        ref={faceInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void handleReplaceSingleFace(f);
        }}
      />

      {/* 1-Click Panorama Slicer */}
      <section className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <span className="inspector-heading">1-Click Panorama Slicer</span>
          <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
            {mode === 'equirectangular' ? '2:1 360°' : 'Photo'}
          </span>
        </div>

        {/* Mode Switch */}
        <div className="grid grid-cols-2 gap-1">
          <ToolButton
            size="xs"
            active={mode === 'equirectangular'}
            onClick={() => setMode('equirectangular')}
          >
            360° Equirectangular
          </ToolButton>
          <ToolButton
            size="xs"
            active={mode === 'wide-photo'}
            onClick={() => setMode('wide-photo')}
          >
            Wide Photo
          </ToolButton>
        </div>

        {/* Upload Dropzone */}
        <div
          onDragOver={(e) => {
            if (!e.dataTransfer.types.includes('Files') && !hasMediaBinDrag(e.dataTransfer)) return;
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={async (e) => {
            e.preventDefault();
            setDragOver(false);
            const payload = parseMediaBinDrag(e.dataTransfer);
            if (payload) {
              const item = getItemById(payload.itemId);
              if (!item || item.kind !== 'image') {
                if (item) pushToast('Drop an image from Media Bin for panorama slicing.', 'warning');
                return;
              }
              const bytes = await resolveItemBytes(item);
              if (!bytes) return;
              const file = new File([bytes], item.originalFileName, { type: item.mimeType || 'image/png' });
              void loadSourceFile(file);
              return;
            }
            const f = e.dataTransfer.files?.[0];
            if (f) void loadSourceFile(f);
          }}
          onClick={() => sourceInputRef.current?.click()}
          className={`p-3 border border-dashed rounded-[2px] cursor-pointer text-center transition-colors ${
            dragOver
              ? 'border-[var(--accent)] bg-[var(--accent-muted)]'
              : 'border-[var(--border-strong)] bg-[var(--bg-canvas)] hover:border-[var(--accent)]/70'
          }`}
        >
          {sourceImage ? (
            <div className="flex flex-col gap-0.5">
              <span className="text-[11px] font-medium text-[var(--text-primary)] truncate">
                {sourceImage.name}
              </span>
              <span className="font-mono-tech text-[10px] text-[var(--accent)]">
                {sourceImage.rgba.width}×{sourceImage.rgba.height} · click to replace
              </span>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-1 text-[11px] text-[var(--text-muted)]">
              <PixelIcon name="upload" size={16} />
              <span>Drop or choose panorama image</span>
            </div>
          )}
        </div>

        {/* Face Resolution */}
        <div className="flex flex-col gap-1">
          <span className="text-[10px] font-mono-tech uppercase text-[var(--text-muted)]">
            Face Resolution
          </span>
          <div className="grid grid-cols-3 gap-1">
            {FACE_SIZES.map((sz) => (
              <ToolButton
                key={sz}
                size="xs"
                active={faceSize === sz}
                onClick={() => setFaceSize(sz)}
              >
                {sz}×{sz}
              </ToolButton>
            ))}
          </div>
        </div>

        {/* Yaw Dial + Optional Mirror Toggle */}
        <div className="flex items-center justify-between gap-3 px-2 py-2 bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px]">
          <RotaryDial
            label="YAW"
            value={yawDeg}
            min={0}
            max={360}
            step={1}
            defaultValue={0}
            unit="°"
            size={42}
            onChange={setYawDeg}
          />
          <div className="flex-1 flex flex-col gap-2">
            {mode === 'wide-photo' && (
              <ToggleSwitch
                checked={mirrorEdges}
                onChange={setMirrorEdges}
                label="Edge Mirroring"
              />
            )}
            <PrecisionSlider
              label="Blur"
              value={blurRadius}
              min={0}
              max={6}
              step={1}
              unit="px"
              labelWidth="w-14"
              onChange={setBlurRadius}
            />
            <PrecisionSlider
              label="Vignette"
              value={vignetteStrength}
              min={0}
              max={100}
              step={5}
              unit="%"
              labelWidth="w-14"
              onChange={setVignetteStrength}
            />
          </div>
        </div>

        <ToolButton
          size="sm"
          variant="primary"
          disabled={!sourceImage || slicingProgress !== null}
          onClick={() => void handleSliceAndApply()}
          className="w-full"
        >
          <PixelIcon name="grid" size={16} />
          {slicingProgress
            ? `Slicing Face ${slicingProgress.current}/${slicingProgress.total}...`
            : 'Slice & Apply All 6 Faces'}
        </ToolButton>
      </section>

      <div className="h-px bg-[var(--border)]" />

      {/* 6-Face Grid Strip */}
      <section className="flex flex-col gap-2">
        <span className="inspector-heading">6-Face Cubemap (panorama_0..5)</span>
        <div className="grid grid-cols-2 gap-2">
          {PANORAMA_FACES.map((face, idx) => {
            const url = panoramaUrls[idx];
            const dim = panoramaDims[idx];
            const entry = assets.find((a) => a.path === face.path);
            return (
              <div
                key={face.path}
                className="bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px] overflow-hidden flex flex-col"
              >
                <div className="relative aspect-square checkerboard border-b border-[var(--border)] flex items-center justify-center">
                  {url ? (
                    <img
                      src={url}
                      alt={face.label}
                      className="w-full h-full object-cover pixelated"
                    />
                  ) : (
                    <span className="font-mono-tech text-[9px] text-[var(--text-muted)]">
                      missing
                    </span>
                  )}
                  <span className="absolute top-1 left-1 px-1 py-0.5 bg-black/80 text-white font-mono-tech text-[9px]">
                    {face.index} · {face.label}
                  </span>
                  {entry?.edited && (
                    <span className="absolute top-1 right-1 w-2 h-2 bg-[var(--accent)] border border-black" title="Edited" />
                  )}
                </div>

                <div className="px-1.5 py-1 flex items-center justify-between text-[9px] font-mono-tech text-[var(--text-muted)] border-b border-[var(--border)]">
                  <span>{face.axis}</span>
                  <span>{dim ? `${dim.width}×${dim.height}` : '—'}</span>
                </div>

                <div className="p-1 flex items-center justify-between gap-0.5">
                  <ToolButton
                    size="xs"
                    variant="ghost"
                    title="Replace individual face"
                    className="flex-1 px-0"
                    onClick={() => {
                      pendingFacePathRef.current = face.path;
                      faceInputRef.current?.click();
                    }}
                  >
                    <PixelIcon name="upload" size={16} />
                  </ToolButton>
                  <ToolButton
                    size="xs"
                    variant="ghost"
                    title="Rotate 90° CW"
                    className="flex-1 px-0"
                    disabled={!url}
                    onClick={() => void handleRotateFace90(face.path)}
                  >
                    <PixelIcon name="refresh" size={16} />
                  </ToolButton>
                  <ToolButton
                    size="xs"
                    variant="ghost"
                    title="Open in Pixel Art Studio"
                    className="flex-1 px-0"
                    onClick={() => setActivePath(face.path)}
                  >
                    <PixelIcon name="pencil" size={16} />
                  </ToolButton>
                  <ToolButton
                    size="xs"
                    variant="ghost"
                    title="Clone from another texture"
                    className="flex-1 px-0"
                    onClick={() => onOpenCloneModal(face.path)}
                  >
                    <PixelIcon name="copy" size={16} />
                  </ToolButton>
                  <ToolButton
                    size="xs"
                    variant="ghost"
                    title="Reset face to vanilla"
                    className="flex-1 px-0"
                    disabled={!entry?.edited}
                    onClick={() => {
                      void resetAssetToVanilla([face.path]).then(() => onAssetsUpdated());
                    }}
                  >
                    <PixelIcon name="undo" size={16} />
                  </ToolButton>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
