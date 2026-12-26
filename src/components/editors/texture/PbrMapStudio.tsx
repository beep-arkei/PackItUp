import React, { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_NORMAL_PARAMS,
  LABPBR_DIELECTRIC_PRESETS,
  LABPBR_METAL_PRESETS,
  LABPBR_POROSITY_SSS_PRESETS,
  LABPBR_SMOOTHNESS_PRESETS,
  autoMaskEmissiveSpecular,
  createDefaultNormalMap,
  createDefaultSpecularMap,
  emissiveByteToPercent,
  emissivePercentToByte,
  generateLabPbrNormalMap,
  getChannelByte,
  getChannelDefaultByte,
  recomputeNormalsFromHeight,
  renderLabPbrChannelPreview,
  setChannelByte,
  type LabPbrNormalParams,
  type PbrChannelView,
  type PbrPaintChannel,
} from '../../../core/labPbr';
import { useResizableSplit } from '../../../core/useResizableSplit';
import { ToolButton } from '../../ui/ToolButton';
import { ToggleSwitch } from '../../ui/ToggleSwitch';
import { RotaryDial } from '../../ui/RotaryDial';
import { PrecisionSlider } from '../../ui/PrecisionSlider';
import { PixelIcon } from '../../ui/PixelIcon';
import { ContextMenu, type ContextMenuItem } from '../../ui/ContextMenu';

export interface LivePbrMaps {
  width: number;
  height: number;
  normalRgba: Uint8ClampedArray;
  specularRgba: Uint8ClampedArray;
}

export interface PbrMapStudioHandle {
  save: () => Promise<boolean>;
  getMaps: () => LivePbrMaps;
}

type PbrTool = 'brush' | 'eraser' | 'fill' | 'marquee' | 'eyedropper';

interface SelectionRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

interface PbrSnapshot {
  normal: Uint8ClampedArray;
  spec: Uint8ClampedArray;
}

interface PbrMapStudioProps {
  diffusePath: string;
  normalPath: string;
  specularPath: string;
  diffuseWidth: number;
  diffuseHeight: number;
  diffuseRgba: Uint8ClampedArray;
  initialNormalRgba: Uint8ClampedArray | null;
  initialSpecularRgba: Uint8ClampedArray | null;
  hasSavedCompanions: boolean;
  onLivePbrChange: (maps: LivePbrMaps) => void;
  onSavePbrMaps: (maps: LivePbrMaps) => Promise<void>;
  onClearPbrMaps: () => Promise<void>;
  onDirtyChange: (dirty: boolean) => void;
  onRegisterUndoRedo: (handlers: { undo?: () => void; redo?: () => void }) => void;
}

const PAINT_CHANNELS: { id: PbrPaintChannel; label: string; mapTag: string; view: PbrChannelView }[] = [
  { id: 'height', label: 'Height / POM', mapTag: '_n.A', view: 'height' },
  { id: 'ao', label: 'AO', mapTag: '_n.B', view: 'ao' },
  { id: 'smoothness', label: 'Smoothness', mapTag: '_s.R', view: 'smoothness' },
  { id: 'metallic', label: 'Reflectance / Metal', mapTag: '_s.G', view: 'metallic' },
  { id: 'porosity-sss', label: 'Porosity / SSS', mapTag: '_s.B', view: 'porosity-sss' },
  { id: 'emissive', label: 'Emissive', mapTag: '_s.A', view: 'emissive' },
];

const VIEW_MODES: { id: PbrChannelView; label: string }[] = [
  { id: 'combined', label: 'Combined PBR' },
  { id: 'normal-rgb', label: 'Normal RGB' },
  { id: 'height', label: 'Height / POM' },
  { id: 'ao', label: 'AO' },
  { id: 'smoothness', label: 'Smoothness' },
  { id: 'metallic', label: 'Metallic' },
  { id: 'porosity-sss', label: 'Porosity / SSS' },
  { id: 'emissive', label: 'Emissive' },
];

export const PbrMapStudio = React.forwardRef<PbrMapStudioHandle, PbrMapStudioProps>(
  (
    {
      diffusePath,
      normalPath,
      specularPath,
      diffuseWidth,
      diffuseHeight,
      diffuseRgba,
      initialNormalRgba,
      initialSpecularRgba,
      hasSavedCompanions,
      onLivePbrChange,
      onSavePbrMaps,
      onClearPbrMaps,
      onDirtyChange,
      onRegisterUndoRedo,
    },
    ref
  ) => {
    const w = Math.max(1, diffuseWidth);
    const h = Math.max(1, diffuseHeight);

    const [normalData, setNormalData] = useState<Uint8ClampedArray>(() =>
      initialNormalRgba && initialNormalRgba.length === w * h * 4
        ? new Uint8ClampedArray(initialNormalRgba)
        : createDefaultNormalMap(w, h)
    );
    const [specData, setSpecData] = useState<Uint8ClampedArray>(() =>
      initialSpecularRgba && initialSpecularRgba.length === w * h * 4
        ? new Uint8ClampedArray(initialSpecularRgba)
        : createDefaultSpecularMap(w, h)
    );

    const normalRef = useRef(normalData);
    const specRef = useRef(specData);
    normalRef.current = normalData;
    specRef.current = specData;

    const [undoStack, setUndoStack] = useState<PbrSnapshot[]>([]);
    const [redoStack, setRedoStack] = useState<PbrSnapshot[]>([]);
    const [dirty, setDirty] = useState(false);

    const [paintChannel, setPaintChannel] = useState<PbrPaintChannel>('height');
    const [viewMode, setViewMode] = useState<PbrChannelView>('combined');
    const [tool, setTool] = useState<PbrTool>('brush');
    const [brushSize, setBrushSize] = useState(1);
    const [alphaLock, setAlphaLock] = useState(true);
    const [diffuseOverlayOpacity, setDiffuseOverlayOpacity] = useState(0);
    const [selection, setSelection] = useState<SelectionRect | null>(null);

    // Channel brush values
    const [channelValues, setChannelValues] = useState<Record<PbrPaintChannel, number>>({
      height: 192,
      ao: 160,
      smoothness: 180,
      metallic: 230, // Iron preset default
      'porosity-sss': 128,
      emissive: 220,
    });

    // Normal generator parameters
    const [normalParams, setNormalParams] = useState<LabPbrNormalParams>(DEFAULT_NORMAL_PARAMS);

    // Emissive auto-mask parameters
    const [emissiveThreshold, setEmissiveThreshold] = useState(72);
    const [emissiveGlowPct, setEmissiveGlowPct] = useState(90);
    const [detectOreVeins, setDetectOreVeins] = useState(true);

    // Viewport pan / zoom
    const [zoom, setZoom] = useState(() => {
      const m = Math.max(w, h);
      return m <= 16 ? 20 : m <= 32 ? 12 : m <= 64 ? 6 : 3;
    });
    const [pan, setPan] = useState({ x: 0, y: 0 });
    const [spaceHeld, setSpaceHeld] = useState(false);
    const [saving, setSaving] = useState(false);
    const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; items: ContextMenuItem[] } | null>(null);

    const viewportRef = useRef<HTMLDivElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const diffuseOverlayRef = useRef<HTMLCanvasElement>(null);
    const paintingRef = useRef(false);
    const panningRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
    const marqueeStartRef = useRef<{ x: number; y: number } | null>(null);
    const strokeSnapRef = useRef<PbrSnapshot | null>(null);

    const inspectorSplit = useResizableSplit({
      initial: 296,
      min: 248,
      max: 460,
      axis: 'x',
      invert: true,
      storageKey: 'packitup:split:pbr-inspector',
    });

    // Sync initial maps when texture changes
    useEffect(() => {
      const nextN =
        initialNormalRgba && initialNormalRgba.length === w * h * 4
          ? new Uint8ClampedArray(initialNormalRgba)
          : createDefaultNormalMap(w, h);
      const nextS =
        initialSpecularRgba && initialSpecularRgba.length === w * h * 4
          ? new Uint8ClampedArray(initialSpecularRgba)
          : createDefaultSpecularMap(w, h);
      setNormalData(nextN);
      setSpecData(nextS);
      setUndoStack([]);
      setRedoStack([]);
      setSelection(null);
      setDirty(false);
      onDirtyChange(false);
      onLivePbrChange({ width: w, height: h, normalRgba: nextN, specularRgba: nextS });
    }, [diffusePath, w, h, initialNormalRgba, initialSpecularRgba]);

    // Push live updates to 3D preview
    useEffect(() => {
      onLivePbrChange({ width: w, height: h, normalRgba: normalData, specularRgba: specData });
    }, [normalData, specData, w, h, onLivePbrChange]);

    useEffect(() => {
      onDirtyChange(dirty);
    }, [dirty, onDirtyChange]);

    const pushUndo = useCallback((snap?: PbrSnapshot) => {
      const entry = snap ?? {
        normal: new Uint8ClampedArray(normalRef.current),
        spec: new Uint8ClampedArray(specRef.current),
      };
      setUndoStack((prev) => [...prev.slice(-49), entry]);
      setRedoStack([]);
      setDirty(true);
    }, []);

    const undo = useCallback(() => {
      setUndoStack((prev) => {
        if (prev.length === 0) return prev;
        const last = prev[prev.length - 1];
        setRedoStack((r) => [
          ...r,
          {
            normal: new Uint8ClampedArray(normalRef.current),
            spec: new Uint8ClampedArray(specRef.current),
          },
        ]);
        setNormalData(new Uint8ClampedArray(last.normal));
        setSpecData(new Uint8ClampedArray(last.spec));
        setDirty(true);
        return prev.slice(0, -1);
      });
    }, []);

    const redo = useCallback(() => {
      setRedoStack((prev) => {
        if (prev.length === 0) return prev;
        const last = prev[prev.length - 1];
        setUndoStack((u) => [
          ...u,
          {
            normal: new Uint8ClampedArray(normalRef.current),
            spec: new Uint8ClampedArray(specRef.current),
          },
        ]);
        setNormalData(new Uint8ClampedArray(last.normal));
        setSpecData(new Uint8ClampedArray(last.spec));
        setDirty(true);
        return prev.slice(0, -1);
      });
    }, []);

    useEffect(() => {
      onRegisterUndoRedo({ undo, redo });
      return () => onRegisterUndoRedo({});
    }, [undo, redo, onRegisterUndoRedo]);

    const handleSave = useCallback(async (): Promise<boolean> => {
      setSaving(true);
      try {
        await onSavePbrMaps({
          width: w,
          height: h,
          normalRgba: new Uint8ClampedArray(normalRef.current),
          specularRgba: new Uint8ClampedArray(specRef.current),
        });
        setDirty(false);
        return true;
      } catch {
        return false;
      } finally {
        setSaving(false);
      }
    }, [onSavePbrMaps, w, h]);

    useImperativeHandle(
      ref,
      () => ({
        save: handleSave,
        getMaps: () => ({
          width: w,
          height: h,
          normalRgba: new Uint8ClampedArray(normalRef.current),
          specularRgba: new Uint8ClampedArray(specRef.current),
        }),
      }),
      [handleSave, w, h]
    );

    // Draw 2D LabPBR preview canvas
    useEffect(() => {
      const c = canvasRef.current;
      if (!c) return;
      c.width = w;
      c.height = h;
      const previewRgba = renderLabPbrChannelPreview(
        diffuseRgba,
        normalData,
        specData,
        w,
        h,
        viewMode
      );
      const ctx = c.getContext('2d')!;
      ctx.putImageData(
        new ImageData(new Uint8ClampedArray(previewRgba.buffer as ArrayBuffer), w, h),
        0,
        0
      );
    }, [diffuseRgba, normalData, specData, w, h, viewMode]);

    // Draw diffuse reference overlay
    useEffect(() => {
      const c = diffuseOverlayRef.current;
      if (!c) return;
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d')!;
      ctx.putImageData(
        new ImageData(new Uint8ClampedArray(diffuseRgba.buffer as ArrayBuffer), w, h),
        0,
        0
      );
    }, [diffuseRgba, w, h]);

    // Keyboard shortcuts (Space pan + tools)
    useEffect(() => {
      const onKeyDown = (e: KeyboardEvent) => {
        if ((e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'SELECT') return;
        if (e.code === 'Space') {
          setSpaceHeld(true);
          return;
        }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
          e.preventDefault();
          if (e.shiftKey) redo();
          else undo();
          return;
        }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
          e.preventDefault();
          redo();
          return;
        }
        const k = e.key.toLowerCase();
        if (k === 'b') setTool('brush');
        else if (k === 'e') setTool('eraser');
        else if (k === 'g') setTool('fill');
        else if (k === 'm') setTool('marquee');
        else if (k === 'i') setTool('eyedropper');
        else if (k === 'escape') setSelection(null);
      };
      const onKeyUp = (e: KeyboardEvent) => {
        if (e.code === 'Space') setSpaceHeld(false);
      };
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      return () => {
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
      };
    }, [undo, redo]);

    const normSel = useMemo(() => {
      if (!selection) return null;
      return {
        x0: Math.max(0, Math.min(selection.x0, selection.x1)),
        y0: Math.max(0, Math.min(selection.y0, selection.y1)),
        x1: Math.min(w - 1, Math.max(selection.x0, selection.x1)),
        y1: Math.min(h - 1, Math.max(selection.y0, selection.y1)),
      };
    }, [selection, w, h]);

    const isInsideSel = useCallback(
      (x: number, y: number): boolean => {
        if (!normSel) return true;
        return x >= normSel.x0 && x <= normSel.x1 && y >= normSel.y0 && y <= normSel.y1;
      },
      [normSel]
    );

    const getPixelFromEvent = (e: React.PointerEvent): { x: number; y: number } | null => {
      const c = canvasRef.current;
      if (!c) return null;
      const rect = c.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      const x = Math.floor(((e.clientX - rect.left) / rect.width) * w);
      const y = Math.floor(((e.clientY - rect.top) / rect.height) * h);
      if (x < 0 || y < 0 || x >= w || y >= h) return null;
      return { x, y };
    };

    const paintDab = useCallback(
      (px: number, py: number, value: number) => {
        const half = Math.floor(brushSize / 2);
        const nextN = new Uint8ClampedArray(normalRef.current);
        const nextS = new Uint8ClampedArray(specRef.current);
        let changed = false;

        for (let dy = -half; dy < brushSize - half; dy++) {
          for (let dx = -half; dx < brushSize - half; dx++) {
            const x = px + dx;
            const y = py + dy;
            if (x < 0 || y < 0 || x >= w || y >= h) continue;
            if (!isInsideSel(x, y)) continue;
            const idx = y * w + x;
            if (alphaLock && diffuseRgba[idx * 4 + 3] < 10) continue;
            setChannelByte(nextN, nextS, idx, paintChannel, value);
            changed = true;
          }
        }
        if (!changed) return;

        if (paintChannel === 'height') {
          const recomputed = recomputeNormalsFromHeight(
            nextN,
            w,
            h,
            normalParams.bumpStrength,
            normalParams.edgeSharpness,
            normalParams.seamlessWrap
          );
          setNormalData(recomputed);
        } else if (paintChannel === 'ao') {
          setNormalData(nextN);
        } else {
          setSpecData(nextS);
        }
      },
      [brushSize, w, h, isInsideSel, alphaLock, diffuseRgba, paintChannel, normalParams]
    );

    const floodFillChannel = useCallback(
      (sx: number, sy: number, value: number) => {
        if (!isInsideSel(sx, sy)) return;
        const startIdx = sy * w + sx;
        const targetVal = getChannelByte(normalRef.current, specRef.current, startIdx, paintChannel);
        if (targetVal === value) return;
        pushUndo();
        const nextN = new Uint8ClampedArray(normalRef.current);
        const nextS = new Uint8ClampedArray(specRef.current);
        const visited = new Uint8Array(w * h);
        const stack: [number, number][] = [[sx, sy]];
        visited[startIdx] = 1;

        while (stack.length > 0) {
          const [cx, cy] = stack.pop()!;
          const idx = cy * w + cx;
          if (alphaLock && diffuseRgba[idx * 4 + 3] < 10) continue;
          if (!isInsideSel(cx, cy)) continue;
          if (getChannelByte(nextN, nextS, idx, paintChannel) !== targetVal) continue;
          setChannelByte(nextN, nextS, idx, paintChannel, value);

          const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
          for (const [dx, dy] of dirs) {
            const nx = cx + dx;
            const ny = cy + dy;
            if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
            const ni = ny * w + nx;
            if (visited[ni]) continue;
            visited[ni] = 1;
            stack.push([nx, ny]);
          }
        }

        if (paintChannel === 'height') {
          setNormalData(
            recomputeNormalsFromHeight(
              nextN,
              w,
              h,
              normalParams.bumpStrength,
              normalParams.edgeSharpness,
              normalParams.seamlessWrap
            )
          );
        } else if (paintChannel === 'ao') {
          setNormalData(nextN);
        } else {
          setSpecData(nextS);
        }
      },
      [w, h, isInsideSel, paintChannel, pushUndo, alphaLock, diffuseRgba, normalParams]
    );

    const fillActiveRegion = useCallback(
      (value: number) => {
        pushUndo();
        const nextN = new Uint8ClampedArray(normalRef.current);
        const nextS = new Uint8ClampedArray(specRef.current);
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            if (!isInsideSel(x, y)) continue;
            const idx = y * w + x;
            if (alphaLock && diffuseRgba[idx * 4 + 3] < 10) continue;
            setChannelByte(nextN, nextS, idx, paintChannel, value);
          }
        }
        if (paintChannel === 'height') {
          setNormalData(
            recomputeNormalsFromHeight(
              nextN,
              w,
              h,
              normalParams.bumpStrength,
              normalParams.edgeSharpness,
              normalParams.seamlessWrap
            )
          );
        } else if (paintChannel === 'ao') {
          setNormalData(nextN);
        } else {
          setSpecData(nextS);
        }
      },
      [pushUndo, h, w, isInsideSel, alphaLock, diffuseRgba, paintChannel, normalParams]
    );

    const handleAutoGenerateNormals = useCallback(() => {
      pushUndo();
      const generated = generateLabPbrNormalMap(diffuseRgba, w, h, normalParams);
      setNormalData(generated);
      setViewMode('normal-rgb');
    }, [pushUndo, diffuseRgba, w, h, normalParams]);

    const handleAutoMaskEmissive = useCallback(() => {
      pushUndo();
      const glowByte = emissivePercentToByte(emissiveGlowPct);
      const masked = autoMaskEmissiveSpecular(diffuseRgba, specRef.current, w, h, {
        threshold: emissiveThreshold,
        glowByte,
        detectOreVeins,
      });
      setSpecData(masked);
      setPaintChannel('emissive');
      setViewMode('emissive');
    }, [pushUndo, diffuseRgba, w, h, emissiveGlowPct, emissiveThreshold, detectOreVeins]);

    const handleClearBoth = useCallback(async () => {
      pushUndo();
      const defN = createDefaultNormalMap(w, h);
      const defS = createDefaultSpecularMap(w, h);
      setNormalData(defN);
      setSpecData(defS);
      if (hasSavedCompanions) {
        await onClearPbrMaps();
        setDirty(false);
      }
    }, [pushUndo, w, h, hasSavedCompanions, onClearPbrMaps]);

    const handlePointerDown = (e: React.PointerEvent) => {
      if (e.button === 1 || (e.button === 0 && spaceHeld)) {
        e.preventDefault();
        panningRef.current = { startX: e.clientX, startY: e.clientY, origX: pan.x, origY: pan.y };
        e.currentTarget.setPointerCapture(e.pointerId);
        return;
      }
      if (e.button !== 0) return;

      const pt = getPixelFromEvent(e);
      if (!pt) return;

      const activeTool = e.altKey ? 'eyedropper' : tool;
      if (activeTool === 'eyedropper') {
        const sampled = getChannelByte(normalRef.current, specRef.current, pt.y * w + pt.x, paintChannel);
        setChannelValues((prev) => ({ ...prev, [paintChannel]: sampled }));
        return;
      }
      if (activeTool === 'marquee') {
        marqueeStartRef.current = pt;
        setSelection({ x0: pt.x, y0: pt.y, x1: pt.x, y1: pt.y });
        e.currentTarget.setPointerCapture(e.pointerId);
        return;
      }
      const paintVal = activeTool === 'eraser' ? getChannelDefaultByte(paintChannel) : channelValues[paintChannel];
      if (activeTool === 'fill') {
        floodFillChannel(pt.x, pt.y, paintVal);
        return;
      }

      strokeSnapRef.current = {
        normal: new Uint8ClampedArray(normalRef.current),
        spec: new Uint8ClampedArray(specRef.current),
      };
      paintingRef.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      paintDab(pt.x, pt.y, paintVal);
    };

    const handlePointerMove = (e: React.PointerEvent) => {
      if (panningRef.current) {
        setPan({
          x: panningRef.current.origX + (e.clientX - panningRef.current.startX),
          y: panningRef.current.origY + (e.clientY - panningRef.current.startY),
        });
        return;
      }
      if (marqueeStartRef.current) {
        const pt = getPixelFromEvent(e);
        if (pt) {
          setSelection({ x0: marqueeStartRef.current.x, y0: marqueeStartRef.current.y, x1: pt.x, y1: pt.y });
        }
        return;
      }
      if (!paintingRef.current) return;
      const pt = getPixelFromEvent(e);
      if (!pt) return;
      const paintVal = tool === 'eraser' ? getChannelDefaultByte(paintChannel) : channelValues[paintChannel];
      paintDab(pt.x, pt.y, paintVal);
    };

    const handlePointerUp = () => {
      panningRef.current = null;
      marqueeStartRef.current = null;
      if (paintingRef.current && strokeSnapRef.current) {
        pushUndo(strokeSnapRef.current);
      }
      strokeSnapRef.current = null;
      paintingRef.current = false;
    };

    const openContextMenu = (e: React.MouseEvent) => {
      e.preventDefault();
      setCtxMenu({
        x: e.clientX,
        y: e.clientY,
        items: [
          {
            label: normSel ? 'Fill Selection with Brush Value' : 'Fill Channel with Brush Value',
            icon: 'fill',
            action: () => fillActiveRegion(channelValues[paintChannel]),
          },
          {
            label: 'Auto-Generate Normals from Diffuse',
            icon: 'sparkles',
            action: handleAutoGenerateNormals,
          },
          {
            label: 'Auto-Mask Bright / Ore Emissive',
            icon: 'dodge',
            action: handleAutoMaskEmissive,
          },
          { divider: true },
          ...(normSel
            ? [{ label: 'Clear Selection', icon: 'close' as const, action: () => setSelection(null) }]
            : []),
          {
            label: 'Reset Active Channel',
            icon: 'refresh',
            action: () => fillActiveRegion(getChannelDefaultByte(paintChannel)),
          },
          {
            label: 'Reset / Clear Both PBR Maps',
            icon: 'trash',
            danger: true,
            action: () => void handleClearBoth(),
          },
        ],
      });
    };

    const currentVal = channelValues[paintChannel];
    const currentEmPct = emissiveByteToPercent(channelValues.emissive);
    const activeMetal = LABPBR_METAL_PRESETS.find((m) => m.byte === channelValues.metallic);

    return (
      <div className="flex-1 min-h-0 flex flex-col bg-[var(--bg-app)]">
        {/* Channel Tabs & View Mode Strip */}
        <div className="px-2.5 py-1 shrink-0 flex flex-wrap items-center justify-between gap-2 bg-[#141417] border-b border-[var(--border)]">
          <div className="flex items-center gap-1 flex-wrap">
            <span className="font-mono-tech text-[9px] uppercase tracking-wider text-[var(--text-muted)] mr-1">
              Paint Channel
            </span>
            {PAINT_CHANNELS.map((ch) => (
              <ToolButton
                key={ch.id}
                size="xs"
                active={paintChannel === ch.id}
                onClick={() => {
                  setPaintChannel(ch.id);
                  setViewMode(ch.view);
                }}
                title={`Paint ${ch.label} (${ch.mapTag})`}
              >
                <span>{ch.label}</span>
                <span className="font-mono-tech text-[9px] opacity-70">{ch.mapTag}</span>
              </ToolButton>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <span className="font-mono-tech text-[9px] uppercase tracking-wider text-[var(--text-muted)]">
              View
            </span>
            <select
              value={viewMode}
              onChange={(e) => setViewMode(e.target.value as PbrChannelView)}
              className="h-6 px-1.5 text-[10px] font-mono-tech bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px]"
            >
              {VIEW_MODES.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Main Studio Body */}
        <div className="flex-1 min-h-0 flex">
          {/* Left Compact Tool Rail */}
          <div className="w-10 shrink-0 py-2 flex flex-col items-center gap-1 bg-[var(--bg-panel)] border-r border-[var(--border)]">
            {(
              [
                ['brush', 'pencil', 'Brush (B)'],
                ['eraser', 'eraser', 'Eraser — Channel Default (E)'],
                ['fill', 'fill', 'Flood Fill (G)'],
                ['marquee', 'marquee', 'Marquee Selection (M)'],
                ['eyedropper', 'pipette', 'Sample Byte Value (I / Alt+Click)'],
              ] as [PbrTool, 'pencil' | 'eraser' | 'fill' | 'marquee' | 'pipette', string][]
            ).map(([id, icon, title]) => (
              <ToolButton
                key={id}
                size="xs"
                variant="ghost"
                active={tool === id}
                title={title}
                onClick={() => setTool(id)}
                className="w-7 h-7 px-0"
              >
                <PixelIcon name={icon} size={16} />
              </ToolButton>
            ))}

            <div className="w-5 h-px bg-[var(--border)] my-1" />

            <ToolButton
              size="xs"
              variant="ghost"
              active={alphaLock}
              title="Alpha Lock — paint strictly over opaque diffuse pixels"
              onClick={() => setAlphaLock((v) => !v)}
              className="w-7 h-7 px-0"
            >
              <PixelIcon name="lock" size={16} />
            </ToolButton>

            <div className="w-5 h-px bg-[var(--border)] my-1" />

            <ToolButton
              size="xs"
              variant="ghost"
              disabled={undoStack.length === 0}
              title="Undo (Ctrl+Z)"
              onClick={undo}
              className="w-7 h-7 px-0"
            >
              <PixelIcon name="undo" size={16} />
            </ToolButton>
            <ToolButton
              size="xs"
              variant="ghost"
              disabled={redoStack.length === 0}
              title="Redo (Ctrl+Y)"
              onClick={redo}
              className="w-7 h-7 px-0"
            >
              <PixelIcon name="redo" size={16} />
            </ToolButton>
          </div>

          {/* Center Zoomable Channel Canvas */}
          <div
            ref={viewportRef}
            data-pixel-canvas="true"
            onWheel={(e) => {
              e.preventDefault();
              setZoom((prev) => Math.max(1, Math.min(36, prev + (e.deltaY < 0 ? 1 : -1) * (prev >= 8 ? 2 : 1))));
            }}
            onContextMenu={openContextMenu}
            className="relative flex-1 min-w-0 min-h-0 overflow-hidden bg-[var(--bg-canvas)] flex items-center justify-center"
          >
            {/* Top-left compact tool options overlay */}
            <div className="absolute top-2 left-2 z-20 px-2 py-1 flex flex-wrap items-center gap-2 bg-[var(--bg-panel)] border border-[var(--border)] rounded-[2px] text-[10px] font-mono-tech">
              <label className="flex items-center gap-1.5 text-[var(--text-muted)]">
                <span>SIZE</span>
                <input
                  type="range"
                  min={1}
                  max={8}
                  value={brushSize}
                  onChange={(e) => setBrushSize(Number(e.target.value))}
                  className="studio-slider w-14"
                />
                <span className="text-[var(--text-primary)] w-5">{brushSize}px</span>
              </label>
              <span className="w-px h-3.5 bg-[var(--border)]" />
              <label className="flex items-center gap-1.5 text-[var(--text-muted)]">
                <span>DIFFUSE</span>
                <input
                  type="range"
                  min={0}
                  max={80}
                  value={diffuseOverlayOpacity}
                  onChange={(e) => setDiffuseOverlayOpacity(Number(e.target.value))}
                  className="studio-slider w-14"
                />
                <span className="text-[var(--text-primary)] w-7">{diffuseOverlayOpacity}%</span>
              </label>
              <span className="w-px h-3.5 bg-[var(--border)]" />
              <span className="text-[var(--text-secondary)]">
                {w}×{h} · {Math.round(zoom * 100)}%
              </span>
            </div>

            <div
              style={{
                width: w * zoom,
                height: h * zoom,
                transform: `translate(${pan.x}px, ${pan.y}px)`,
              }}
              className={`relative checkerboard border border-[var(--border-strong)] ${
                spaceHeld ? 'cursor-grab active:cursor-grabbing' : 'cursor-crosshair'
              }`}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
            >
              <canvas
                ref={canvasRef}
                className="w-full h-full pixelated block"
              />
              <canvas
                ref={diffuseOverlayRef}
                style={{ opacity: diffuseOverlayOpacity / 100 }}
                className="pointer-events-none absolute inset-0 w-full h-full pixelated"
              />
              {normSel && (
                <div
                  className="pointer-events-none absolute border border-dashed border-[var(--accent)] bg-[var(--accent)]/10"
                  style={{
                    left: normSel.x0 * zoom,
                    top: normSel.y0 * zoom,
                    width: (normSel.x1 - normSel.x0 + 1) * zoom,
                    height: (normSel.y1 - normSel.y0 + 1) * zoom,
                  }}
                />
              )}
            </div>
          </div>

          <div
            onPointerDown={inspectorSplit.handlePointerDown}
            data-dragging={inspectorSplit.dragging}
            className="dock-splitter-col"
          />

          {/* Right LabPBR Inspector */}
          <aside
            style={{ width: inspectorSplit.size }}
            className="shrink-0 h-full overflow-y-auto overflow-x-hidden bg-[var(--bg-panel)] border-l border-[var(--border)] p-3 flex flex-col gap-3.5"
          >
            {/* Active Channel Brush Value */}
            <section className="flex flex-col gap-2 pb-3 border-b border-[var(--border)]">
              <div className="flex items-center justify-between gap-2">
                <span className="inspector-heading">
                  {PAINT_CHANNELS.find((c) => c.id === paintChannel)?.label}
                </span>
                <span className="font-mono-tech text-[10px] text-[var(--accent)]">
                  {paintChannel === 'emissive'
                    ? `${currentEmPct}% (A=${emissivePercentToByte(currentEmPct)})`
                    : `${currentVal} / 255`}
                </span>
              </div>

              {paintChannel === 'emissive' ? (
                <PrecisionSlider
                  label="Glow"
                  value={currentEmPct}
                  min={0}
                  max={100}
                  unit="%"
                  labelWidth="w-10"
                  onChange={(pct) =>
                    setChannelValues((prev) => ({ ...prev, emissive: emissivePercentToByte(pct) }))
                  }
                />
              ) : (
                <PrecisionSlider
                  label="Value"
                  value={currentVal}
                  min={paintChannel === 'height' ? 1 : 0}
                  max={255}
                  labelWidth="w-10"
                  onChange={(v) => setChannelValues((prev) => ({ ...prev, [paintChannel]: v }))}
                />
              )}

              {/* Channel-specific LabPBR presets */}
              {paintChannel === 'metallic' && (
                <div className="flex flex-col gap-1.5 mt-1">
                  <div className="flex items-center justify-between text-[9px] font-mono-tech uppercase text-[var(--text-muted)]">
                    <span>LabPBR Hardcoded Metals (230–237)</span>
                    {activeMetal && <span className="text-[var(--accent)]">{activeMetal.label}</span>}
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {LABPBR_METAL_PRESETS.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setChannelValues((prev) => ({ ...prev, metallic: m.byte }))}
                        title={`${m.label} (G = ${m.byte})`}
                        className={`h-7 px-1 flex items-center gap-1 rounded-[2px] border text-[9px] font-mono-tech cursor-pointer ${
                          channelValues.metallic === m.byte
                            ? 'bg-[var(--accent-muted)] border-[var(--accent)] text-[var(--accent)]'
                            : 'bg-[var(--bg-elevated)] border-[var(--border)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <span
                          className="w-2.5 h-2.5 shrink-0 border border-black/40"
                          style={{ backgroundColor: m.swatch }}
                        />
                        <span className="truncate">{m.byte}</span>
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-1 mt-0.5">
                    {LABPBR_DIELECTRIC_PRESETS.map((p) => (
                      <ToolButton
                        key={p.label}
                        size="xs"
                        active={channelValues.metallic === p.byte}
                        onClick={() => setChannelValues((prev) => ({ ...prev, metallic: p.byte }))}
                        className="font-mono-tech"
                      >
                        {p.label} {p.byte}
                      </ToolButton>
                    ))}
                  </div>
                </div>
              )}

              {paintChannel === 'smoothness' && (
                <div className="flex flex-wrap gap-1 mt-1">
                  {LABPBR_SMOOTHNESS_PRESETS.map((p) => (
                    <ToolButton
                      key={p.label}
                      size="xs"
                      active={channelValues.smoothness === p.byte}
                      onClick={() => setChannelValues((prev) => ({ ...prev, smoothness: p.byte }))}
                      className="font-mono-tech"
                    >
                      {p.label} {p.byte}
                    </ToolButton>
                  ))}
                </div>
              )}

              {paintChannel === 'porosity-sss' && (
                <div className="flex flex-wrap gap-1 mt-1">
                  {LABPBR_POROSITY_SSS_PRESETS.map((p) => (
                    <ToolButton
                      key={p.label}
                      size="xs"
                      active={channelValues['porosity-sss'] === p.byte}
                      onClick={() => setChannelValues((prev) => ({ ...prev, 'porosity-sss': p.byte }))}
                      className="font-mono-tech"
                    >
                      {p.label} {p.byte}
                    </ToolButton>
                  ))}
                </div>
              )}

              <ToolButton
                size="xs"
                onClick={() => fillActiveRegion(channelValues[paintChannel])}
                className="w-full justify-center mt-1"
              >
                <PixelIcon name="fill" size={16} />
                {normSel ? 'Fill Selection' : 'Fill Channel'}
              </ToolButton>
            </section>

            {/* Normal & Height Map Auto-Generator (_n.png) */}
            <section className="flex flex-col gap-2.5 pb-3 border-b border-[var(--border)]">
              <div className="flex items-center justify-between">
                <span className="inspector-heading">Normal Map (_n.png)</span>
                <span className="font-mono-tech text-[9px] text-[var(--text-muted)]">R=X G=Y B=AO A=H</span>
              </div>

              <div className="flex items-center justify-around py-1">
                <RotaryDial
                  label="Bump"
                  value={normalParams.bumpStrength}
                  min={0.5}
                  max={10}
                  step={0.5}
                  defaultValue={2.5}
                  size={44}
                  onChange={(v) => setNormalParams((p) => ({ ...p, bumpStrength: v }))}
                />
                <RotaryDial
                  label="AO"
                  value={normalParams.aoStrength}
                  min={0}
                  max={100}
                  step={5}
                  defaultValue={55}
                  unit="%"
                  size={44}
                  onChange={(v) => setNormalParams((p) => ({ ...p, aoStrength: v }))}
                />
              </div>

              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="text-[var(--text-secondary)]">Edge Sharpness</span>
                <div className="flex gap-1">
                  {([1, 2, 3] as const).map((r) => (
                    <ToolButton
                      key={r}
                      size="xs"
                      active={normalParams.edgeSharpness === r}
                      onClick={() => setNormalParams((p) => ({ ...p, edgeSharpness: r }))}
                      className="font-mono-tech"
                    >
                      {r}px
                    </ToolButton>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <ToggleSwitch
                  checked={normalParams.invertHeight}
                  onChange={(v) => setNormalParams((p) => ({ ...p, invertHeight: v }))}
                  label="Invert Height"
                />
                <ToggleSwitch
                  checked={normalParams.seamlessWrap}
                  onChange={(v) => setNormalParams((p) => ({ ...p, seamlessWrap: v }))}
                  label="Seamless Tile Wrap"
                />
              </div>

              <ToolButton
                size="sm"
                variant="primary"
                onClick={handleAutoGenerateNormals}
                className="w-full justify-center"
              >
                <PixelIcon name="sparkles" size={16} />
                Auto-Generate from Diffuse
              </ToolButton>
            </section>

            {/* Auto-Mask Bright / Ore Emissive Pixels */}
            <section className="flex flex-col gap-2 pb-3 border-b border-[var(--border)]">
              <div className="flex items-center justify-between">
                <span className="inspector-heading">Emissive Auto-Mask</span>
                <span className="font-mono-tech text-[9px] text-[var(--text-muted)]">_s.A (1–254)</span>
              </div>

              <PrecisionSlider
                label="Thresh"
                value={emissiveThreshold}
                min={20}
                max={95}
                unit="%"
                labelWidth="w-11"
                onChange={setEmissiveThreshold}
              />
              <PrecisionSlider
                label="Power"
                value={emissiveGlowPct}
                min={10}
                max={100}
                unit="%"
                labelWidth="w-11"
                onChange={setEmissiveGlowPct}
              />
              <ToggleSwitch
                checked={detectOreVeins}
                onChange={setDetectOreVeins}
                label="Detect saturated ore veins"
              />

              <ToolButton
                size="xs"
                onClick={handleAutoMaskEmissive}
                className="w-full justify-center"
              >
                <PixelIcon name="dodge" size={16} />
                Auto-Mask Bright / Ore Pixels
              </ToolButton>
            </section>

            {/* Output paths & Save / Clear */}
            <section className="mt-auto flex flex-col gap-2 pt-1">
              <div className="p-2 bg-[#121214] border border-[#2e2e33] rounded-[2px] font-mono-tech text-[9px] text-[var(--text-muted)] flex flex-col gap-0.5 break-all">
                <span>N: {normalPath.split('/').pop()}</span>
                <span>S: {specularPath.split('/').pop()}</span>
              </div>

              <ToolButton
                size="md"
                variant="primary"
                disabled={saving}
                onClick={() => void handleSave()}
                className="w-full justify-center"
              >
                <PixelIcon name="save" size={16} />
                {saving ? 'Saving...' : dirty ? 'Save PBR Maps *' : 'Save PBR Maps'}
              </ToolButton>

              <ToolButton
                size="xs"
                variant="danger"
                onClick={() => void handleClearBoth()}
                className="w-full justify-center"
              >
                <PixelIcon name="trash" size={16} />
                Reset / Clear PBR Maps
              </ToolButton>
            </section>
          </aside>
        </div>

        {ctxMenu && (
          <ContextMenu x={ctxMenu.x} y={ctxMenu.y} items={ctxMenu.items} onClose={() => setCtxMenu(null)} />
        )}
      </div>
    );
  }
);

PbrMapStudio.displayName = 'PbrMapStudio';
