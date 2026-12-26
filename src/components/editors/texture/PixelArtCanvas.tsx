import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import {
  perceptualColorDistance,
  removeBorderBackground,
  removeColorAtPoint,
} from '../../../core/backgroundRemover';
import {
  LAYER_BLEND_MODES,
  applyDodgeBurnColor,
  blendChannel,
  centerCropFitRgba,
  cleanPixelPerfectStroke,
  createFullSelection,
  createMagicWandSelection,
  createRectSelection,
  flipRgbaHorizontal,
  flipRgbaVertical,
  generateAutoOutline,
  getEllipsePixels,
  getSelectionBounds,
  invertSelectionMask,
  replaceColorInBuffer,
  rotateRgba90CCW,
  wrapOffsetRgba,
  type LayerBlendMode,
} from '../../../core/pixelOps';
import { rotateRgba90CW } from '../../../core/panoramaSlicer';
import { ToolButton } from '../../ui/ToolButton';
import { PixelIcon, type PixelIconName } from '../../ui/PixelIcon';
import { PrecisionSlider } from '../../ui/PrecisionSlider';
import { ContextMenu, type ContextMenuItem } from '../../ui/ContextMenu';
import { DockablePanel } from '../../workspace/DockablePanel';

export type DrawTool =
  | 'marquee'
  | 'wand'
  | 'move'
  | 'pencil'
  | 'eraser'
  | 'eyedropper'
  | 'fill'
  | 'color-replace'
  | 'dodge'
  | 'dither'
  | 'bg-remove'
  | 'line'
  | 'rect'
  | 'ellipse';

export interface PixelLayer {
  id: string;
  name: string;
  visible: boolean;
  opacity: number; // 0..100
  alphaLock: boolean;
  blendMode: LayerBlendMode;
  data: Uint8ClampedArray;
}

export interface PixelArtCanvasHandle {
  replaceAllWithUndo: (imgData: ImageData) => void;
  addLayerWithUndo: (imgData: ImageData, name?: string) => void;
  getActiveLayerCanvas: () => HTMLCanvasElement | null;
  getCompositeImageData: () => ImageData | null;
}

interface PixelArtCanvasProps {
  width: number;
  height: number;
  initialImageData: ImageData | null;
  vanillaImageData?: ImageData | null;
  initialHasZeroAlphaRgb?: boolean;
  isEmissiveEyes?: boolean;
  onOpenPixelize?: () => void;
  onOpenClone?: () => void;
  onResetVanilla?: () => void;
  highlightUvRect?: { x: number; y: number; w: number; h: number; label?: string } | null;
  onHoverPixel?: (pos: { x: number; y: number } | null) => void;
  onCompositeChange: (canvas: HTMLCanvasElement) => void;
  onDirtyChange?: (dirty: boolean) => void;
  onTelemetry: (patch: { cursorX?: number | null; cursorY?: number | null; zoom?: number | null; resolution?: string | null }) => void;
  onRegisterUndoRedo: (handlers: { undo?: () => void; redo?: () => void }) => void;
}

function hexToRgba(hex: string, alpha = 255): [number, number, number, number] {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) || 0;
  const g = parseInt(clean.slice(2, 4), 16) || 0;
  const b = parseInt(clean.slice(4, 6), 16) || 0;
  return [r, g, b, alpha];
}

function rgbaToHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let rp = 0, gp = 0, bp = 0;
  if (h < 60) [rp, gp, bp] = [c, x, 0];
  else if (h < 120) [rp, gp, bp] = [x, c, 0];
  else if (h < 180) [rp, gp, bp] = [0, c, x];
  else if (h < 240) [rp, gp, bp] = [0, x, c];
  else if (h < 300) [rp, gp, bp] = [x, 0, c];
  else [rp, gp, bp] = [c, 0, x];
  return [Math.round((rp + m) * 255), Math.round((gp + m) * 255), Math.round((bp + m) * 255)];
}

function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const rf = r / 255, gf = g / 255, bf = b / 255;
  const max = Math.max(rf, gf, bf), min = Math.min(rf, gf, bf);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rf) h = 60 * (((gf - bf) / d) % 6);
    else if (max === gf) h = 60 * ((bf - rf) / d + 2);
    else h = 60 * ((rf - gf) / d + 4);
  }
  if (h < 0) h += 360;
  const s = max === 0 ? 0 : d / max;
  return [h, s, max];
}

function cloneLayers(layers: PixelLayer[]): PixelLayer[] {
  return layers.map((l) => ({ ...l, data: new Uint8ClampedArray(l.data) }));
}

function extractMatchingLayerData(
  imgData: ImageData | null,
  width: number,
  height: number
): Uint8ClampedArray {
  const safeW = Math.max(1, Math.floor(width));
  const safeH = Math.max(1, Math.floor(height));
  const expectedLen = safeW * safeH * 4;
  if (!imgData) return new Uint8ClampedArray(expectedLen);
  if (imgData.data.length === expectedLen) {
    return new Uint8ClampedArray(imgData.data);
  }
  if (imgData.width > 0 && imgData.height > 0 && imgData.data.length === imgData.width * imgData.height * 4) {
    const srcCanvas = document.createElement('canvas');
    srcCanvas.width = imgData.width;
    srcCanvas.height = imgData.height;
    srcCanvas.getContext('2d')!.putImageData(imgData, 0, 0);
    const dstCanvas = document.createElement('canvas');
    dstCanvas.width = safeW;
    dstCanvas.height = safeH;
    const dctx = dstCanvas.getContext('2d')!;
    dctx.imageSmoothingEnabled = false;
    dctx.drawImage(srcCanvas, 0, 0, safeW, safeH);
    return new Uint8ClampedArray(dctx.getImageData(0, 0, safeW, safeH).data);
  }
  return new Uint8ClampedArray(expectedLen);
}

function compositeLayersStraightRgba(
  layers: PixelLayer[],
  width: number,
  height: number
): Uint8ClampedArray {
  const safeW = Math.max(1, Math.floor(width));
  const safeH = Math.max(1, Math.floor(height));
  const expectedLen = safeW * safeH * 4;
  const out = new Uint8ClampedArray(expectedLen);

  let wroteFirstVisible = false;
  for (const layer of layers) {
    if (!layer.visible || layer.opacity <= 0) continue;
    if (layer.data.length !== expectedLen) continue;
    const layerOp = Math.max(0, Math.min(1, layer.opacity / 100));

    if (!wroteFirstVisible && layerOp >= 0.999 && layer.blendMode === 'normal') {
      // Preserve base layer verbatim including alpha=0 RGB pixels (enderman_eyes.png, etc.)
      out.set(layer.data);
      wroteFirstVisible = true;
      continue;
    }

    wroteFirstVisible = true;
    const src = layer.data;
    const mode = layer.blendMode;
    for (let i = 0; i < expectedLen; i += 4) {
      const sa = (src[i + 3] / 255) * layerOp;
      const sr = src[i];
      const sg = src[i + 1];
      const sb = src[i + 2];

      if (sa <= 0) {
        if (out[i + 3] === 0 && out[i] === 0 && out[i + 1] === 0 && out[i + 2] === 0 && (sr | sg | sb) > 0) {
          out[i] = sr;
          out[i + 1] = sg;
          out[i + 2] = sb;
        }
        continue;
      }

      const da = out[i + 3] / 255;
      const outA = sa + da * (1 - sa);
      if (outA <= 0) continue;

      const br = da > 0 ? blendChannel(out[i], sr, mode) : sr;
      const bg = da > 0 ? blendChannel(out[i + 1], sg, mode) : sg;
      const bb = da > 0 ? blendChannel(out[i + 2], sb, mode) : sb;

      out[i] = Math.round((br * sa + out[i] * da * (1 - sa)) / outA);
      out[i + 1] = Math.round((bg * sa + out[i + 1] * da * (1 - sa)) / outA);
      out[i + 2] = Math.round((bb * sa + out[i + 2] * da * (1 - sa)) / outA);
      out[i + 3] = Math.round(outA * 255);
    }
  }
  return out;
}

function compositeLayersToCanvas(layers: PixelLayer[], width: number, height: number): HTMLCanvasElement {
  const safeW = Math.max(1, Math.floor(width));
  const safeH = Math.max(1, Math.floor(height));
  const out = document.createElement('canvas');
  out.width = safeW;
  out.height = safeH;
  const rgba = compositeLayersStraightRgba(layers, safeW, safeH);
  out.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(rgba.buffer as ArrayBuffer), safeW, safeH), 0, 0);
  return out;
}

const TOOL_GROUPS: [DrawTool, PixelIconName, string][][] = [
  [
    ['marquee', 'marquee', 'Rectangular Marquee (M)'],
    ['wand', 'wand', 'Magic Wand Selection (W)'],
    ['move', 'move', 'Move / Nudge Layer or Selection (V)'],
  ],
  [
    ['pencil', 'pencil', 'Pencil (B)'],
    ['eraser', 'eraser', 'Eraser (E)'],
    ['eyedropper', 'pipette', 'Eyedropper (I / Alt+Click)'],
    ['fill', 'fill', 'Flood Fill (G)'],
    ['color-replace', 'palette', 'Color Replacer (R)'],
    ['dodge', 'dodge', 'Dodge & Burn (D · Shift to darken)'],
    ['dither', 'dither', 'Dither Brush (2×2)'],
    ['bg-remove', 'scissors', 'Background Remover'],
  ],
  [
    ['line', 'line', 'Line (L)'],
    ['rect', 'rect', 'Rectangle (U)'],
    ['ellipse', 'circle', 'Ellipse / Circle (O)'],
  ],
];

export const PixelArtCanvas = forwardRef<PixelArtCanvasHandle, PixelArtCanvasProps>(({
  width,
  height,
  initialImageData,
  vanillaImageData = null,
  initialHasZeroAlphaRgb = false,
  isEmissiveEyes = false,
  onOpenPixelize,
  onOpenClone,
  onResetVanilla,
  highlightUvRect = null,
  onHoverPixel,
  onCompositeChange,
  onDirtyChange,
  onTelemetry,
  onRegisterUndoRedo,
}, ref) => {
  const [layers, setLayers] = useState<PixelLayer[]>(() => [
    {
      id: 'layer_base',
      name: 'Base',
      visible: true,
      opacity: 100,
      alphaLock: false,
      blendMode: 'normal',
      data: extractMatchingLayerData(initialImageData, width, height),
    },
  ]);
  const [activeLayerId, setActiveLayerId] = useState('layer_base');
  const [renamingLayerId, setRenamingLayerId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const [tool, setTool] = useState<DrawTool>('pencil');
  const [brushSize, setBrushSize] = useState(1);
  const [brushAlpha, setBrushAlpha] = useState(100);
  const [eraserStrength, setEraserStrength] = useState(100);
  const [pixelPerfect, setPixelPerfect] = useState(false);
  const [fillTolerance, setFillTolerance] = useState(0);
  const [fillTransparent, setFillTransparent] = useState(false);
  const [fillContiguous, setFillContiguous] = useState(true);
  const [wandTolerance, setWandTolerance] = useState(16);
  const [wandContiguous, setWandContiguous] = useState(true);
  const [replaceTolerance, setReplaceTolerance] = useState(12);
  const [bgTolerance, setBgTolerance] = useState(32);
  const [bgContiguous, setBgContiguous] = useState(true);
  const [bgDefringe, setBgDefringe] = useState(1);
  const [bgIncludeInterior, setBgIncludeInterior] = useState(false);
  const [autoBgPreview, setAutoBgPreview] = useState<{
    layerId: string;
    originalData: Uint8ClampedArray;
    removedCount: number;
  } | null>(null);
  const autoBgPreviewRef = useRef(autoBgPreview);
  autoBgPreviewRef.current = autoBgPreview;
  const eraseSnapshotRef = useRef<Uint8ClampedArray | null>(null);
  const strokePointsRef = useRef<[number, number][]>([]);
  const strokeBaseRef = useRef<Uint8ClampedArray | null>(null);

  const [mirrorX, setMirrorX] = useState(false);
  const [mirrorY, setMirrorY] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [showTile3x3, setShowTile3x3] = useState(false);
  const [rectFilled, setRectFilled] = useState(false);
  const [revealZeroAlphaRgb, setRevealZeroAlphaRgb] = useState(initialHasZeroAlphaRgb || isEmissiveEyes);
  const [rightClickMode, setRightClickMode] = useState<'menu' | 'secondary'>('menu');

  // Minecraft utility micro-bars
  const [showWrapBar, setShowWrapBar] = useState(false);
  const [wrapDx, setWrapDx] = useState(0);
  const [wrapDy, setWrapDy] = useState(0);
  const [showOutlineBar, setShowOutlineBar] = useState(false);
  const [outlineMode, setOutlineMode] = useState<'outer' | 'inner'>('outer');
  const [showVanillaGhost, setShowVanillaGhost] = useState(false);
  const [vanillaGhostOpacity, setVanillaGhostOpacity] = useState(35);

  // Selection & internal pixel clipboard
  const [selection, setSelection] = useState<Uint8Array | null>(null);
  const [pixelClipboard, setPixelClipboard] = useState<{ width: number; height: number; data: Uint8ClampedArray } | null>(null);

  // Primary & Secondary colors + swatches
  const [hexColor, setHexColor] = useState('#d99b38');
  const [secondaryHex, setSecondaryHex] = useState('#18181b');
  const [hsv, setHsv] = useState<[number, number, number]>(() => rgbToHsv(217, 155, 56));
  const [hiddenSwatches, setHiddenSwatches] = useState<Set<string>>(() => new Set());

  const [zoom, setZoom] = useState(() =>
    Math.min(3200, Math.max(25, Math.round((320 / Math.max(1, width, height)) * 100)))
  );
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);

  const [undoStack, setUndoStack] = useState<PixelLayer[][]>([]);
  const [redoStack, setRedoStack] = useState<PixelLayer[][]>([]);
  const [compositeDataUrl, setCompositeDataUrl] = useState<string | null>(null);

  // Unified right-click context menu state
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; items: ContextMenuItem[] } | null>(null);

  const viewportRef = useRef<HTMLDivElement>(null);
  const displayCanvasRef = useRef<HTMLCanvasElement>(null);
  const selectionCanvasRef = useRef<HTMLCanvasElement>(null);
  const ghostCanvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const activeMouseBtnRef = useRef<number>(0);
  const panStartRef = useRef<{ x: number; y: number; origX: number; origY: number } | null>(null);
  const shapeStartRef = useRef<{ x: number; y: number } | null>(null);
  const previewBeforeShapeRef = useRef<Uint8ClampedArray | null>(null);
  const moveStartRef = useRef<{ x: number; y: number; origData: Uint8ClampedArray; origSelection: Uint8Array | null } | null>(null);
  const svRef = useRef<HTMLDivElement>(null);
  const hueRef = useRef<HTMLCanvasElement>(null);

  // Reset layers if dimensions or initialImageData identity changes
  useEffect(() => {
    const baseData = extractMatchingLayerData(initialImageData, width, height);
    const next: PixelLayer[] = [
      { id: 'layer_base', name: 'Base', visible: true, opacity: 100, alphaLock: false, blendMode: 'normal', data: baseData },
    ];
    setLayers(next);
    setActiveLayerId('layer_base');
    setSelection(null);
    setUndoStack([]);
    setRedoStack([]);
    setAutoBgPreview(null);
    const fitZoom = Math.min(3200, Math.max(25, Math.round((320 / Math.max(1, width, height)) * 100)));
    setZoom(fitZoom);
    setPan({ x: 0, y: 0 });
    onTelemetry({ resolution: `${width}x${height}`, zoom: fitZoom });
  }, [width, height, initialImageData]);

  // Draw HSV color wheel once on hue canvas
  useEffect(() => {
    const canvas = hueRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    const outerR = cx - 2;
    const innerR = outerR - 14;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    for (let deg = 0; deg < 360; deg++) {
      const a0 = ((deg - 0.8) * Math.PI) / 180;
      const a1 = ((deg + 0.8) * Math.PI) / 180;
      ctx.beginPath();
      ctx.arc(cx, cy, outerR, a0, a1);
      ctx.arc(cx, cy, innerR, a1, a0, true);
      ctx.closePath();
      ctx.fillStyle = `hsl(${deg}, 100%, 50%)`;
      ctx.fill();
    }
  }, []);

  // Re-composite to display canvas & emit parent update
  useEffect(() => {
    const safeW = Math.max(1, Math.floor(width));
    const safeH = Math.max(1, Math.floor(height));
    const expectedLen = safeW * safeH * 4;
    if (expectedLen <= 0 || layers.length === 0 || layers.some((l) => l.data.length !== expectedLen)) {
      return;
    }
    const rawRgba = compositeLayersStraightRgba(layers, safeW, safeH);
    const comp = document.createElement('canvas');
    comp.width = safeW;
    comp.height = safeH;

    const dispRgba = new Uint8ClampedArray(rawRgba);
    if (revealZeroAlphaRgb) {
      for (let i = 0; i < dispRgba.length; i += 4) {
        if (dispRgba[i + 3] === 0 && (dispRgba[i] > 0 || dispRgba[i + 1] > 0 || dispRgba[i + 2] > 0)) {
          dispRgba[i + 3] = 255;
        }
      }
    }
    comp.getContext('2d')!.putImageData(new ImageData(dispRgba, safeW, safeH), 0, 0);

    const disp = displayCanvasRef.current;
    if (disp) {
      const ctx = disp.getContext('2d')!;
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, safeW, safeH);
      ctx.drawImage(comp, 0, 0);
    }
    if (showTile3x3) {
      setCompositeDataUrl(comp.toDataURL('image/png'));
    }
    onCompositeChange(comp);
  }, [layers, width, height, revealZeroAlphaRgb, showTile3x3, onCompositeChange]);

  // Draw Vanilla Ghost / Onion-Skin overlay canvas
  useEffect(() => {
    if (!showVanillaGhost || !vanillaImageData) return;
    const c = ghostCanvasRef.current;
    if (!c) return;
    c.width = width;
    c.height = height;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, width, height);
    if (vanillaImageData.width === width && vanillaImageData.height === height) {
      ctx.putImageData(vanillaImageData, 0, 0);
    }
  }, [showVanillaGhost, vanillaImageData, width, height]);

  // Render crisp selection outline on overlay canvas
  useEffect(() => {
    const c = selectionCanvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, c.width, c.height);
    if (!selection) return;
    const img = ctx.createImageData(c.width, c.height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const p = y * width + x;
        if (!selection[p]) continue;
        const onEdge =
          x === 0 ||
          x === width - 1 ||
          y === 0 ||
          y === height - 1 ||
          !selection[p - 1] ||
          !selection[p + 1] ||
          !selection[p - width] ||
          !selection[p + width];
        if (!onEdge) continue;
        const i = p * 4;
        const dash = ((x + y) & 1) === 0;
        img.data[i] = dash ? 255 : 18;
        img.data[i + 1] = dash ? 215 : 18;
        img.data[i + 2] = dash ? 90 : 20;
        img.data[i + 3] = 220;
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [selection, width, height]);

  // Extracted swatches from current texture
  const extractedSwatches = useMemo(() => {
    const counts = new Map<string, number>();
    const active = layers.find((l) => l.id === activeLayerId) ?? layers[0];
    if (!active) return [];
    const d = active.data;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 128) continue;
      const hex = rgbaToHex(d[i], d[i + 1], d[i + 2]);
      if (hiddenSwatches.has(hex)) continue;
      counts.set(hex, (counts.get(hex) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map(([hex]) => hex);
  }, [layers, activeLayerId, hiddenSwatches]);

  const pushUndo = useCallback(() => {
    setUndoStack((prev) => [...prev.slice(-49), cloneLayers(layers)]);
    setRedoStack([]);
  }, [layers]);

  const undo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setRedoStack((r) => [...r, cloneLayers(layers)]);
      setLayers(cloneLayers(last));
      return prev.slice(0, -1);
    });
  }, [layers]);

  const redo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setUndoStack((u) => [...u, cloneLayers(layers)]);
      setLayers(cloneLayers(last));
      return prev.slice(0, -1);
    });
  }, [layers]);

  useEffect(() => {
    onRegisterUndoRedo({ undo, redo });
    return () => onRegisterUndoRedo({});
  }, [undo, redo, onRegisterUndoRedo]);

  useEffect(() => {
    onDirtyChange?.(undoStack.length > 0 || autoBgPreview !== null);
  }, [undoStack.length, autoBgPreview, onDirtyChange]);

  const swapPrimarySecondary = useCallback(() => {
    setHexColor(secondaryHex);
    setSecondaryHex(hexColor);
    const [r, g, b] = hexToRgba(secondaryHex);
    setHsv(rgbToHsv(r, g, b));
  }, [hexColor, secondaryHex]);

  const resetPrimarySecondary = useCallback(() => {
    setHexColor('#ffffff');
    setSecondaryHex('#000000');
    setHsv(rgbToHsv(255, 255, 255));
  }, []);

  // Expose imperative actions for TextureEditor & PixelizeModal
  useImperativeHandle(
    ref,
    () => ({
      replaceAllWithUndo: (imgData: ImageData) => {
        pushUndo();
        const id = `layer_base_${Date.now()}`;
        setLayers([
          {
            id,
            name: 'Base',
            visible: true,
            opacity: 100,
            alphaLock: false,
            blendMode: 'normal',
            data: extractMatchingLayerData(imgData, width, height),
          },
        ]);
        setActiveLayerId(id);
      },
      addLayerWithUndo: (imgData: ImageData, name = 'Pixelized') => {
        pushUndo();
        const data = extractMatchingLayerData(imgData, width, height);
        const id = `layer_pix_${Date.now()}`;
        setLayers((prev) => [
          ...prev,
          { id, name, visible: true, opacity: 100, alphaLock: false, blendMode: 'normal', data },
        ]);
        setActiveLayerId(id);
      },
      getActiveLayerCanvas: () => {
        const active = layers.find((l) => l.id === activeLayerId) ?? layers[0];
        const expectedLen = Math.max(1, Math.floor(width)) * Math.max(1, Math.floor(height)) * 4;
        if (!active || active.data.length !== expectedLen) return null;
        const c = document.createElement('canvas');
        c.width = width;
        c.height = height;
        c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(active.data), width, height), 0, 0);
        return c;
      },
      getCompositeImageData: () => {
        const safeW = Math.max(1, Math.floor(width));
        const safeH = Math.max(1, Math.floor(height));
        const expectedLen = safeW * safeH * 4;
        if (layers.length === 0 || layers.some((l) => l.data.length !== expectedLen)) return null;
        const rgba = compositeLayersStraightRgba(layers, safeW, safeH);
        return new ImageData(new Uint8ClampedArray(rgba.buffer as ArrayBuffer), safeW, safeH);
      },
    }),
    [layers, activeLayerId, width, height, pushUndo]
  );

  // Selection & clipboard operations
  const handleSelectAll = useCallback(() => {
    setSelection(createFullSelection(width, height));
  }, [width, height]);

  const handleDeselect = useCallback(() => {
    setSelection(null);
  }, []);

  const handleInvertSelection = useCallback(() => {
    setSelection((prev) => (prev ? invertSelectionMask(prev) : createFullSelection(width, height)));
  }, [width, height]);

  const handleCopySelection = useCallback(() => {
    const active = layers.find((l) => l.id === activeLayerId);
    if (!active) return;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let p = 0; p < width * height; p++) {
      if (selection && !selection[p]) continue;
      const i = p * 4;
      data[i] = active.data[i];
      data[i + 1] = active.data[i + 1];
      data[i + 2] = active.data[i + 2];
      data[i + 3] = active.data[i + 3];
    }
    setPixelClipboard({ width, height, data });
  }, [layers, activeLayerId, selection, width, height]);

  const handleDeleteSelection = useCallback(() => {
    const active = layers.find((l) => l.id === activeLayerId);
    if (!active || !selection) return;
    pushUndo();
    setLayers((prev) =>
      prev.map((l) => {
        if (l.id !== activeLayerId) return l;
        const copy = new Uint8ClampedArray(l.data);
        for (let p = 0; p < width * height; p++) {
          if (!selection[p]) continue;
          const i = p * 4;
          copy[i] = 0;
          copy[i + 1] = 0;
          copy[i + 2] = 0;
          copy[i + 3] = 0;
        }
        return { ...l, data: copy };
      })
    );
  }, [layers, activeLayerId, selection, width, height, pushUndo]);

  const handleCutSelection = useCallback(() => {
    handleCopySelection();
    if (selection) {
      handleDeleteSelection();
    } else {
      pushUndo();
      setLayers((prev) =>
        prev.map((l) => (l.id === activeLayerId ? { ...l, data: new Uint8ClampedArray(width * height * 4) } : l))
      );
    }
  }, [handleCopySelection, handleDeleteSelection, selection, pushUndo, activeLayerId, width, height]);

  const handlePasteInternal = useCallback(() => {
    if (!pixelClipboard) return false;
    pushUndo();
    const id = `layer_paste_${Date.now()}`;
    const pasted = extractMatchingLayerData(
      new ImageData(new Uint8ClampedArray(pixelClipboard.data), pixelClipboard.width, pixelClipboard.height),
      width,
      height
    );
    setLayers((prev) => [
      ...prev,
      { id, name: 'Pasted', visible: true, opacity: 100, alphaLock: false, blendMode: 'normal', data: pasted },
    ]);
    setActiveLayerId(id);
    return true;
  }, [pixelClipboard, pushUndo, width, height]);

  // Nudge pixels (Move tool or Arrow keys)
  const nudgeActiveLayer = useCallback(
    (dx: number, dy: number) => {
      pushUndo();
      setLayers((prev) =>
        prev.map((l) => {
          if (l.id !== activeLayerId) return l;
          const next = new Uint8ClampedArray(width * height * 4);
          if (!selection) {
            for (let y = 0; y < height; y++) {
              for (let x = 0; x < width; x++) {
                const tx = x + dx;
                const ty = y + dy;
                if (tx < 0 || ty < 0 || tx >= width || ty >= height) continue;
                const s = (y * width + x) * 4;
                const d = (ty * width + tx) * 4;
                next[d] = l.data[s];
                next[d + 1] = l.data[s + 1];
                next[d + 2] = l.data[s + 2];
                next[d + 3] = l.data[s + 3];
              }
            }
          } else {
            next.set(l.data);
            for (let p = 0; p < width * height; p++) {
              if (!selection[p]) continue;
              const i = p * 4;
              next[i] = 0; next[i + 1] = 0; next[i + 2] = 0; next[i + 3] = 0;
            }
            for (let y = 0; y < height; y++) {
              for (let x = 0; x < width; x++) {
                const p = y * width + x;
                if (!selection[p]) continue;
                const tx = x + dx;
                const ty = y + dy;
                if (tx < 0 || ty < 0 || tx >= width || ty >= height) continue;
                const s = p * 4;
                const d = (ty * width + tx) * 4;
                next[d] = l.data[s];
                next[d + 1] = l.data[s + 1];
                next[d + 2] = l.data[s + 2];
                next[d + 3] = l.data[s + 3];
              }
            }
          }
          return { ...l, data: next };
        })
      );
      if (selection) {
        setSelection((prev) => {
          if (!prev) return null;
          const nextSel = new Uint8Array(width * height);
          for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
              if (!prev[y * width + x]) continue;
              const tx = x + dx;
              const ty = y + dy;
              if (tx >= 0 && ty >= 0 && tx < width && ty < height) {
                nextSel[ty * width + tx] = 1;
              }
            }
          }
          return nextSel;
        });
      }
    },
    [activeLayerId, pushUndo, selection, width, height]
  );

  // Transform helpers on active layer
  const applyLayerTransform = useCallback(
    (fn: (data: Uint8ClampedArray) => Uint8ClampedArray) => {
      pushUndo();
      setLayers((prev) =>
        prev.map((l) => (l.id === activeLayerId ? { ...l, data: fn(l.data) } : l))
      );
    },
    [activeLayerId, pushUndo]
  );

  const handleFlipH = () => applyLayerTransform((d) => flipRgbaHorizontal(d, width, height));
  const handleFlipV = () => applyLayerTransform((d) => flipRgbaVertical(d, width, height));
  const handleRotateCW = () => {
    if (width !== height) return;
    applyLayerTransform((d) => rotateRgba90CW({ width, height, data: d }).data);
  };
  const handleRotateCCW = () => {
    if (width !== height) return;
    applyLayerTransform((d) => rotateRgba90CCW(d, width, height).data);
  };
  const handleCenterFit = () => applyLayerTransform((d) => centerCropFitRgba(d, width, height));
  const handleClearLayer = () =>
    applyLayerTransform(() => new Uint8ClampedArray(width * height * 4));
  const handleApplyWrap = (dx: number, dy: number) =>
    applyLayerTransform((d) => wrapOffsetRgba(d, width, height, dx, dy));
  const handleApplyOutline = () => {
    const rgba = hexToRgba(hexColor, 255);
    applyLayerTransform((d) => generateAutoOutline(d, width, height, rgba, outlineMode, selection));
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const lower = e.key.toLowerCase();
      const ctrl = e.ctrlKey || e.metaKey;

      if (ctrl && lower === 'z' && !e.shiftKey) { e.preventDefault(); undo(); return; }
      if (ctrl && (lower === 'y' || (lower === 'z' && e.shiftKey))) { e.preventDefault(); redo(); return; }
      if (ctrl && lower === 'a') { e.preventDefault(); handleSelectAll(); return; }
      if (ctrl && lower === 'd') { e.preventDefault(); handleDeselect(); return; }
      if (ctrl && e.shiftKey && lower === 'i') { e.preventDefault(); handleInvertSelection(); return; }
      if (ctrl && lower === 'c') { e.preventDefault(); handleCopySelection(); return; }
      if (ctrl && lower === 'x') { e.preventDefault(); handleCutSelection(); return; }
      if (ctrl && lower === 'v' && pixelClipboard) {
        e.preventDefault();
        handlePasteInternal();
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selection) { e.preventDefault(); handleDeleteSelection(); return; }
      }
      if (e.key === 'Escape') { setCtxMenu(null); setSelection(null); return; }

      if (ctrl || e.altKey) return;
      const step = e.shiftKey ? 4 : 1;
      if (e.key === 'ArrowLeft') { e.preventDefault(); nudgeActiveLayer(-step, 0); return; }
      if (e.key === 'ArrowRight') { e.preventDefault(); nudgeActiveLayer(step, 0); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); nudgeActiveLayer(0, -step); return; }
      if (e.key === 'ArrowDown') { e.preventDefault(); nudgeActiveLayer(0, step); return; }

      const toolKeyMap: Record<string, DrawTool> = {
        m: 'marquee',
        w: 'wand',
        v: 'move',
        b: 'pencil',
        e: 'eraser',
        i: 'eyedropper',
        g: 'fill',
        r: 'color-replace',
        d: 'dodge',
        l: 'line',
        u: 'rect',
        o: 'ellipse',
      };
      if (toolKeyMap[lower]) { setTool(toolKeyMap[lower]); return; }
      if (lower === 'x') { swapPrimarySecondary(); return; }
      if (lower === 't') { setShowTile3x3((v) => !v); return; }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    undo,
    redo,
    handleSelectAll,
    handleDeselect,
    handleInvertSelection,
    handleCopySelection,
    handleCutSelection,
    handlePasteInternal,
    handleDeleteSelection,
    nudgeActiveLayer,
    swapPrimarySecondary,
    pixelClipboard,
    selection,
  ]);

  const pickColorFromComposite = useCallback(
    (px: number, py: number, asSecondary = false) => {
      const comp = compositeLayersToCanvas(layers, width, height);
      const data = comp.getContext('2d')!.getImageData(px, py, 1, 1).data;
      if (data[3] === 0) return;
      const hex = rgbaToHex(data[0], data[1], data[2]);
      if (asSecondary) {
        setSecondaryHex(hex);
      } else {
        setHexColor(hex);
        setHsv(rgbToHsv(data[0], data[1], data[2]));
      }
    },
    [layers, width, height]
  );

  const canWritePixel = (buf: Uint8ClampedArray, x: number, y: number, alphaLock: boolean) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return false;
    const p = y * width + x;
    if (selection && !selection[p]) return false;
    if (alphaLock && buf[p * 4 + 3] === 0) return false;
    return true;
  };

  const stampPixel = (
    buf: Uint8ClampedArray,
    x: number,
    y: number,
    rgba: [number, number, number, number],
    opts?: {
      alphaLock?: boolean;
      eraseRatio?: number;
      eraseSnapshot?: Uint8ClampedArray | null;
      dither?: boolean;
      dodgeDarken?: boolean | null;
    }
  ) => {
    const half = Math.floor(brushSize / 2);
    const alphaLock = Boolean(opts?.alphaLock);
    const drawSingle = (cx: number, cy: number) => {
      for (let dy = 0; dy < brushSize; dy++) {
        for (let dx = 0; dx < brushSize; dx++) {
          const tx = cx - half + dx;
          const ty = cy - half + dy;
          if (!canWritePixel(buf, tx, ty, alphaLock)) continue;
          if (opts?.dither && ((tx + ty) & 1) === 1) continue;
          const idx = (ty * width + tx) * 4;
          if (opts?.dodgeDarken !== undefined && opts?.dodgeDarken !== null) {
            if (buf[idx + 3] === 0) continue;
            const [nr, ng, nb] = applyDodgeBurnColor(buf[idx], buf[idx + 1], buf[idx + 2], opts.dodgeDarken);
            buf[idx] = nr;
            buf[idx + 1] = ng;
            buf[idx + 2] = nb;
          } else if (opts?.eraseRatio !== undefined && opts.eraseRatio < 1 && opts.eraseSnapshot) {
            const origA = opts.eraseSnapshot[idx + 3];
            const nextA = Math.max(0, Math.round(origA * (1 - opts.eraseRatio)));
            if (nextA === 0) {
              buf[idx] = 0; buf[idx + 1] = 0; buf[idx + 2] = 0; buf[idx + 3] = 0;
            } else {
              buf[idx + 3] = nextA;
            }
          } else {
            buf[idx] = rgba[0];
            buf[idx + 1] = rgba[1];
            buf[idx + 2] = rgba[2];
            buf[idx + 3] = alphaLock ? buf[idx + 3] : rgba[3];
          }
        }
      }
    };
    drawSingle(x, y);
    if (mirrorX) drawSingle(width - 1 - x, y);
    if (mirrorY) drawSingle(x, height - 1 - y);
    if (mirrorX && mirrorY) drawSingle(width - 1 - x, height - 1 - y);
  };

  const drawLine = (
    buf: Uint8ClampedArray,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    rgba: [number, number, number, number],
    alphaLock: boolean
  ) => {
    let cx = x0, cy = y0;
    const dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1;
    const dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    while (true) {
      stampPixel(buf, cx, cy, rgba, { alphaLock });
      if (cx === x1 && cy === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; cx += sx; }
      if (e2 <= dx) { err += dx; cy += sy; }
    }
  };

  const drawRect = (
    buf: Uint8ClampedArray,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    rgba: [number, number, number, number],
    alphaLock: boolean
  ) => {
    const minX = Math.max(0, Math.min(x0, x1));
    const maxX = Math.min(width - 1, Math.max(x0, x1));
    const minY = Math.max(0, Math.min(y0, y1));
    const maxY = Math.min(height - 1, Math.max(y0, y1));
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        if (!rectFilled && x !== minX && x !== maxX && y !== minY && y !== maxY) continue;
        if (!canWritePixel(buf, x, y, alphaLock)) continue;
        const idx = (y * width + x) * 4;
        buf[idx] = rgba[0];
        buf[idx + 1] = rgba[1];
        buf[idx + 2] = rgba[2];
        buf[idx + 3] = alphaLock ? buf[idx + 3] : rgba[3];
      }
    }
  };

  const drawEllipse = (
    buf: Uint8ClampedArray,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    rgba: [number, number, number, number],
    alphaLock: boolean
  ) => {
    const pts = getEllipsePixels(x0, y0, x1, y1, rectFilled);
    for (const [x, y] of pts) {
      if (!canWritePixel(buf, x, y, alphaLock)) continue;
      const idx = (y * width + x) * 4;
      buf[idx] = rgba[0];
      buf[idx + 1] = rgba[1];
      buf[idx + 2] = rgba[2];
      buf[idx + 3] = alphaLock ? buf[idx + 3] : rgba[3];
    }
  };

  const floodFill = (
    buf: Uint8ClampedArray,
    sx: number,
    sy: number,
    rgba: [number, number, number, number],
    contiguous: boolean,
    alphaLock: boolean
  ) => {
    const startIdx = (sy * width + sx) * 4;
    const sr = buf[startIdx], sg = buf[startIdx + 1], sb = buf[startIdx + 2], sa = buf[startIdx + 3];
    if (sr === rgba[0] && sg === rgba[1] && sb === rgba[2] && sa === rgba[3]) return;
    const tol = fillTolerance;

    const matches = (idx: number) => {
      const aDiff = Math.abs(buf[idx + 3] - sa);
      if (aDiff > Math.max(2, tol * 2)) return false;
      if (sa === 0 && buf[idx + 3] === 0) return true;
      return perceptualColorDistance(buf[idx], buf[idx + 1], buf[idx + 2], sr, sg, sb) <= tol;
    };

    if (!contiguous) {
      for (let pIdx = 0; pIdx < width * height; pIdx++) {
        if (selection && !selection[pIdx]) continue;
        const idx = pIdx * 4;
        if (alphaLock && buf[idx + 3] === 0) continue;
        if (!matches(idx)) continue;
        buf[idx] = rgba[0];
        buf[idx + 1] = rgba[1];
        buf[idx + 2] = rgba[2];
        buf[idx + 3] = alphaLock ? buf[idx + 3] : rgba[3];
      }
      return;
    }

    const visited = new Uint8Array(width * height);
    const stack: [number, number][] = [[sx, sy]];
    while (stack.length > 0) {
      const [x, y] = stack.pop()!;
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const pIdx = y * width + x;
      if (visited[pIdx]) continue;
      if (selection && !selection[pIdx]) continue;
      const idx = pIdx * 4;
      if (alphaLock && buf[idx + 3] === 0) continue;
      if (!matches(idx)) continue;
      visited[pIdx] = 1;
      buf[idx] = rgba[0];
      buf[idx + 1] = rgba[1];
      buf[idx + 2] = rgba[2];
      buf[idx + 3] = alphaLock ? buf[idx + 3] : rgba[3];
      stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
    }
  };

  // Auto Remove BG live preview handlers
  const cancelAutoBgPreview = useCallback(() => {
    const preview = autoBgPreviewRef.current;
    if (!preview) return;
    setLayers((prev) =>
      prev.map((l) =>
        l.id === preview.layerId ? { ...l, data: new Uint8ClampedArray(preview.originalData) } : l
      )
    );
    setAutoBgPreview(null);
  }, []);

  const applyAutoBgPreview = useCallback(() => {
    const preview = autoBgPreviewRef.current;
    if (!preview) return;
    const undoSnapshot = layers.map((l) =>
      l.id === preview.layerId
        ? { ...l, data: new Uint8ClampedArray(preview.originalData) }
        : { ...l, data: new Uint8ClampedArray(l.data) }
    );
    setUndoStack((prev) => [...prev.slice(-49), undoSnapshot]);
    setRedoStack([]);
    setAutoBgPreview(null);
  }, [layers]);

  const startAutoBgPreview = useCallback(() => {
    const active = layers.find((l) => l.id === activeLayerId);
    if (!active) return;
    const originalData =
      autoBgPreviewRef.current?.layerId === active.id
        ? autoBgPreviewRef.current.originalData
        : new Uint8ClampedArray(active.data);
    const result = removeBorderBackground(originalData, width, height, {
      tolerance: bgTolerance,
      includeInterior: bgIncludeInterior,
      defringe: bgDefringe,
    });
    setLayers((prev) =>
      prev.map((l) => (l.id === active.id ? { ...l, data: result.data } : l))
    );
    setAutoBgPreview({ layerId: active.id, originalData, removedCount: result.removedCount });
  }, [layers, activeLayerId, width, height, bgTolerance, bgIncludeInterior, bgDefringe]);

  useEffect(() => {
    const preview = autoBgPreviewRef.current;
    if (!preview) return;
    const result = removeBorderBackground(preview.originalData, width, height, {
      tolerance: bgTolerance,
      includeInterior: bgIncludeInterior,
      defringe: bgDefringe,
    });
    setLayers((prev) =>
      prev.map((l) => (l.id === preview.layerId ? { ...l, data: result.data } : l))
    );
    setAutoBgPreview((prev) => (prev ? { ...prev, removedCount: result.removedCount } : null));
  }, [bgTolerance, bgIncludeInterior, bgDefringe, width, height]);

  useEffect(() => {
    if (tool !== 'bg-remove' && autoBgPreviewRef.current) {
      cancelAutoBgPreview();
    }
  }, [tool, cancelAutoBgPreview]);

  const getPaintRgbaForButton = useCallback(
    (btn: number): [number, number, number, number] => {
      if (tool === 'eraser' || brushAlpha === 0) return [0, 0, 0, 0];
      const hex = btn === 2 && rightClickMode === 'secondary' ? secondaryHex : hexColor;
      return hexToRgba(hex, Math.round((brushAlpha / 100) * 255));
    },
    [tool, brushAlpha, hexColor, secondaryHex, rightClickMode]
  );

  const getPixelCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = Math.floor(((e.clientX - rect.left) / rect.width) * width);
    const py = Math.floor(((e.clientY - rect.top) / rect.height) * height);
    return {
      x: Math.max(0, Math.min(width - 1, px)),
      y: Math.max(0, Math.min(height - 1, py)),
    };
  };

  const handleCanvasDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button === 1 || (e.button === 0 && isPanning)) {
      panStartRef.current = { x: e.clientX, y: e.clientY, origX: pan.x, origY: pan.y };
      return;
    }
    if (e.button === 2 && rightClickMode === 'menu') {
      return;
    }

    const { x, y } = getPixelCoords(e);
    if (e.altKey || tool === 'eyedropper') {
      pickColorFromComposite(x, y, e.button === 2);
      return;
    }

    const active = layers.find((l) => l.id === activeLayerId);
    if (!active) return;

    if (tool === 'wand') {
      const mask = createMagicWandSelection(active.data, width, height, x, y, wandTolerance, wandContiguous);
      setSelection(mask);
      return;
    }

    if (tool === 'marquee') {
      drawingRef.current = true;
      shapeStartRef.current = { x, y };
      setSelection(createRectSelection(width, height, x, y, x, y));
      return;
    }

    if (tool === 'move') {
      pushUndo();
      drawingRef.current = true;
      moveStartRef.current = {
        x,
        y,
        origData: new Uint8ClampedArray(active.data),
        origSelection: selection ? new Uint8Array(selection) : null,
      };
      return;
    }

    if (tool === 'bg-remove') {
      if (autoBgPreviewRef.current) return;
      pushUndo();
      setLayers((prev) =>
        prev.map((l) => {
          if (l.id !== activeLayerId) return l;
          const res = removeColorAtPoint(l.data, width, height, x, y, {
            tolerance: bgTolerance,
            contiguous: bgContiguous,
            defringe: bgDefringe,
          });
          return { ...l, data: res.data };
        })
      );
      return;
    }

    pushUndo();
    drawingRef.current = true;
    activeMouseBtnRef.current = e.button;
    const rgba = getPaintRgbaForButton(e.button);
    const alphaLock = active.alphaLock;

    if (tool === 'color-replace') {
      setLayers((prev) =>
        prev.map((l) =>
          l.id === activeLayerId
            ? {
                ...l,
                data: replaceColorInBuffer(l.data, width, height, x, y, rgba, replaceTolerance, selection, alphaLock),
              }
            : l
        )
      );
      drawingRef.current = false;
      return;
    }

    if (tool === 'fill') {
      const fillRgba: [number, number, number, number] = fillTransparent ? [0, 0, 0, 0] : rgba;
      setLayers((prev) =>
        prev.map((l) => {
          if (l.id !== activeLayerId) return l;
          const copy = new Uint8ClampedArray(l.data);
          floodFill(copy, x, y, fillRgba, fillContiguous, alphaLock);
          return { ...l, data: copy };
        })
      );
      drawingRef.current = false;
      return;
    }

    if (tool === 'line' || tool === 'rect' || tool === 'ellipse') {
      shapeStartRef.current = { x, y };
      previewBeforeShapeRef.current = new Uint8ClampedArray(active.data);
      return;
    }

    if (tool === 'pencil' && pixelPerfect && brushSize === 1) {
      strokePointsRef.current = [[x, y]];
      strokeBaseRef.current = new Uint8ClampedArray(active.data);
    } else {
      strokePointsRef.current = [];
      strokeBaseRef.current = null;
    }

    const isSoftEraser = tool === 'eraser' && eraserStrength < 100;
    const snap = isSoftEraser ? new Uint8ClampedArray(active.data) : null;
    eraseSnapshotRef.current = snap;

    setLayers((prev) =>
      prev.map((l) => {
        if (l.id !== activeLayerId) return l;
        const copy = new Uint8ClampedArray(l.data);
        stampPixel(copy, x, y, rgba, {
          alphaLock,
          eraseRatio: isSoftEraser ? eraserStrength / 100 : undefined,
          eraseSnapshot: snap,
          dither: tool === 'dither',
          dodgeDarken: tool === 'dodge' ? e.shiftKey : null,
        });
        return { ...l, data: copy };
      })
    );
  };

  const handleCanvasMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (panStartRef.current) {
      setPan({
        x: panStartRef.current.origX + (e.clientX - panStartRef.current.x),
        y: panStartRef.current.origY + (e.clientY - panStartRef.current.y),
      });
      return;
    }
    const { x, y } = getPixelCoords(e);
    onTelemetry({ cursorX: x, cursorY: y, zoom, resolution: `${width}x${height}` });
    onHoverPixel?.({ x, y });

    if (!drawingRef.current) return;

    if (tool === 'marquee' && shapeStartRef.current) {
      setSelection(createRectSelection(width, height, shapeStartRef.current.x, shapeStartRef.current.y, x, y));
      return;
    }

    if (tool === 'move' && moveStartRef.current) {
      const m = moveStartRef.current;
      const dx = x - m.x;
      const dy = y - m.y;
      setLayers((prev) =>
        prev.map((l) => {
          if (l.id !== activeLayerId) return l;
          const next = new Uint8ClampedArray(width * height * 4);
          if (!m.origSelection) {
            for (let py = 0; py < height; py++) {
              for (let px = 0; px < width; px++) {
                const tx = px + dx;
                const ty = py + dy;
                if (tx < 0 || ty < 0 || tx >= width || ty >= height) continue;
                const s = (py * width + px) * 4;
                const d = (ty * width + tx) * 4;
                next[d] = m.origData[s];
                next[d + 1] = m.origData[s + 1];
                next[d + 2] = m.origData[s + 2];
                next[d + 3] = m.origData[s + 3];
              }
            }
          } else {
            next.set(m.origData);
            for (let p = 0; p < width * height; p++) {
              if (!m.origSelection[p]) continue;
              const i = p * 4;
              next[i] = 0; next[i + 1] = 0; next[i + 2] = 0; next[i + 3] = 0;
            }
            for (let py = 0; py < height; py++) {
              for (let px = 0; px < width; px++) {
                if (!m.origSelection[py * width + px]) continue;
                const tx = px + dx;
                const ty = py + dy;
                if (tx < 0 || ty < 0 || tx >= width || ty >= height) continue;
                const s = (py * width + px) * 4;
                const d = (ty * width + tx) * 4;
                next[d] = m.origData[s];
                next[d + 1] = m.origData[s + 1];
                next[d + 2] = m.origData[s + 2];
                next[d + 3] = m.origData[s + 3];
              }
            }
          }
          return { ...l, data: next };
        })
      );
      if (m.origSelection) {
        const nextSel = new Uint8Array(width * height);
        for (let py = 0; py < height; py++) {
          for (let px = 0; px < width; px++) {
            if (!m.origSelection[py * width + px]) continue;
            const tx = px + dx;
            const ty = py + dy;
            if (tx >= 0 && ty >= 0 && tx < width && ty < height) {
              nextSel[ty * width + tx] = 1;
            }
          }
        }
        setSelection(nextSel);
      }
      return;
    }

    const active = layers.find((l) => l.id === activeLayerId);
    const alphaLock = Boolean(active?.alphaLock);
    const rgba = getPaintRgbaForButton(activeMouseBtnRef.current);

    if ((tool === 'line' || tool === 'rect' || tool === 'ellipse') && shapeStartRef.current && previewBeforeShapeRef.current) {
      const start = shapeStartRef.current;
      const base = previewBeforeShapeRef.current;
      setLayers((prev) =>
        prev.map((l) => {
          if (l.id !== activeLayerId) return l;
          const copy = new Uint8ClampedArray(base);
          if (tool === 'line') drawLine(copy, start.x, start.y, x, y, rgba, alphaLock);
          else if (tool === 'rect') drawRect(copy, start.x, start.y, x, y, rgba, alphaLock);
          else drawEllipse(copy, start.x, start.y, x, y, rgba, alphaLock);
          return { ...l, data: copy };
        })
      );
      return;
    }

    if (tool === 'pencil' && pixelPerfect && brushSize === 1 && strokeBaseRef.current) {
      const pts = strokePointsRef.current;
      const last = pts[pts.length - 1];
      if (!last || last[0] !== x || last[1] !== y) {
        pts.push([x, y]);
        const cleaned = cleanPixelPerfectStroke(pts);
        const base = strokeBaseRef.current;
        setLayers((prev) =>
          prev.map((l) => {
            if (l.id !== activeLayerId) return l;
            const copy = new Uint8ClampedArray(base);
            for (const [px, py] of cleaned) {
              stampPixel(copy, px, py, rgba, { alphaLock });
            }
            return { ...l, data: copy };
          })
        );
      }
      return;
    }

    if (tool === 'pencil' || tool === 'eraser' || tool === 'dither' || tool === 'dodge') {
      const isSoftEraser = tool === 'eraser' && eraserStrength < 100;
      const snap = eraseSnapshotRef.current;
      setLayers((prev) =>
        prev.map((l) => {
          if (l.id !== activeLayerId) return l;
          const copy = new Uint8ClampedArray(l.data);
          stampPixel(copy, x, y, rgba, {
            alphaLock,
            eraseRatio: isSoftEraser ? eraserStrength / 100 : undefined,
            eraseSnapshot: snap,
            dither: tool === 'dither',
            dodgeDarken: tool === 'dodge' ? e.shiftKey : null,
          });
          return { ...l, data: copy };
        })
      );
    }
  };

  const handleCanvasUp = () => {
    drawingRef.current = false;
    panStartRef.current = null;
    shapeStartRef.current = null;
    previewBeforeShapeRef.current = null;
    eraseSnapshotRef.current = null;
    moveStartRef.current = null;
    strokePointsRef.current = [];
    strokeBaseRef.current = null;
  };

  // Spacebar pan
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' && document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'TEXTAREA') {
        setIsPanning(true);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setIsPanning(false);
        panStartRef.current = null;
      }
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  const handleWheelZoom = (e: React.WheelEvent) => {
    e.preventDefault();
    const minZoom = width > 320 || height > 320 ? 25 : 100;
    const factor = e.deltaY < 0 ? 1.2 : 1 / 1.2;
    const next = Math.min(3200, Math.max(minZoom, Math.round(zoom * factor)));
    setZoom(next);
    onTelemetry({ zoom: next });
  };

  // Layer operations
  const addLayer = () => {
    pushUndo();
    const id = `layer_${Date.now()}`;
    setLayers((prev) => [
      ...prev,
      { id, name: `Layer ${prev.length + 1}`, visible: true, opacity: 100, alphaLock: false, blendMode: 'normal', data: new Uint8ClampedArray(width * height * 4) },
    ]);
    setActiveLayerId(id);
  };
  const duplicateLayer = (id: string) => {
    const src = layers.find((l) => l.id === id);
    if (!src) return;
    pushUndo();
    const newId = `layer_${Date.now()}`;
    setLayers((prev) => [...prev, { ...src, id: newId, name: `${src.name} copy`, data: new Uint8ClampedArray(src.data) }]);
    setActiveLayerId(newId);
  };
  const deleteLayer = (id: string) => {
    if (layers.length <= 1) return;
    pushUndo();
    setLayers((prev) => {
      const next = prev.filter((l) => l.id !== id);
      if (activeLayerId === id) setActiveLayerId(next[0].id);
      return next;
    });
  };
  const moveLayer = (id: string, dir: -1 | 1) => {
    const idx = layers.findIndex((l) => l.id === id);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= layers.length) return;
    pushUndo();
    const next = [...layers];
    const [m] = next.splice(idx, 1);
    next.splice(target, 0, m);
    setLayers(next);
  };
  const mergeDown = (id: string) => {
    const idx = layers.findIndex((l) => l.id === id);
    if (idx <= 0) return;
    pushUndo();
    const lower = layers[idx - 1];
    const upper = layers[idx];
    const mergedRgba = compositeLayersStraightRgba([lower, upper], width, height);
    const next = layers
      .filter((_, i) => i !== idx)
      .map((l, i) =>
        i === idx - 1 ? { ...l, opacity: 100, blendMode: 'normal' as LayerBlendMode, data: mergedRgba } : l
      );
    setLayers(next);
    setActiveLayerId(lower.id);
  };
  const flattenVisible = () => {
    pushUndo();
    const flatRgba = compositeLayersStraightRgba(layers, width, height);
    const id = `layer_flat_${Date.now()}`;
    setLayers([{ id, name: 'Flattened', visible: true, opacity: 100, alphaLock: false, blendMode: 'normal', data: flatRgba }]);
    setActiveLayerId(id);
  };

  // Context Menu builders
  const openCanvasContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    if (rightClickMode === 'secondary') return;
    setCtxMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
        { label: 'Copy', icon: 'copy', shortcut: 'Ctrl+C', action: handleCopySelection },
        { label: 'Cut', icon: 'scissors', shortcut: 'Ctrl+X', action: handleCutSelection },
        {
          label: 'Paste as New Layer',
          icon: 'clipboard',
          shortcut: 'Ctrl+V',
          disabled: !pixelClipboard,
          disabledReason: !pixelClipboard ? 'Empty' : undefined,
          action: () => void handlePasteInternal(),
        },
        { divider: true },
        { label: 'Select All', icon: 'marquee', shortcut: 'Ctrl+A', action: handleSelectAll },
        {
          label: 'Deselect',
          shortcut: 'Ctrl+D',
          disabled: !selection,
          action: handleDeselect,
        },
        { label: 'Invert Selection', shortcut: 'Ctrl+Shift+I', action: handleInvertSelection },
        { divider: true },
        {
          label: 'Transform',
          icon: 'move',
          submenu: [
            { label: 'Flip Horizontal', icon: 'flip-h', action: handleFlipH },
            { label: 'Flip Vertical', icon: 'flip-v', action: handleFlipV },
            {
              label: 'Rotate 90° CW',
              icon: 'rotate-cw',
              disabled: width !== height,
              disabledReason: width !== height ? 'Square only' : undefined,
              action: handleRotateCW,
            },
            {
              label: 'Rotate 90° CCW',
              icon: 'rotate-ccw',
              disabled: width !== height,
              disabledReason: width !== height ? 'Square only' : undefined,
              action: handleRotateCCW,
            },
            { divider: true },
            {
              label: 'Wrap Offset (+½ W/H)',
              icon: 'tile',
              action: () => handleApplyWrap(Math.floor(width / 2), Math.floor(height / 2)),
            },
            { label: 'Center / Fit Bounds', action: handleCenterFit },
          ],
        },
        { label: '1px Auto-Outline', icon: 'outline', action: () => setShowOutlineBar(true) },
        {
          label: 'Pixelize Active Layer...',
          icon: 'pixelize',
          disabled: !onOpenPixelize,
          action: () => onOpenPixelize?.(),
        },
        {
          label: 'Clone From Another File...',
          icon: 'copy',
          disabled: !onOpenClone,
          action: () => onOpenClone?.(),
        },
        { divider: true },
        {
          label: 'Reset to Vanilla',
          icon: 'refresh',
          danger: true,
          disabled: !onResetVanilla,
          disabledReason: !onResetVanilla ? 'Unedited' : undefined,
          action: () => onResetVanilla?.(),
        },
      ],
    });
  };

  const openLayerContextMenu = (e: React.MouseEvent, layer: PixelLayer) => {
    e.preventDefault();
    e.stopPropagation();
    setActiveLayerId(layer.id);
    const idx = layers.findIndex((l) => l.id === layer.id);
    setCtxMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
        {
          label: 'Rename Layer',
          icon: 'pencil',
          action: () => {
            setRenamingLayerId(layer.id);
            setRenameDraft(layer.name);
          },
        },
        { label: 'Duplicate Layer', icon: 'copy', action: () => duplicateLayer(layer.id) },
        {
          label: layer.alphaLock ? 'Unlock Transparency' : 'Lock Transparency (Alpha Lock)',
          icon: layer.alphaLock ? 'unlock' : 'lock',
          checked: layer.alphaLock,
          action: () =>
            setLayers((prev) =>
              prev.map((l) => (l.id === layer.id ? { ...l, alphaLock: !l.alphaLock } : l))
            ),
        },
        { divider: true },
        {
          label: 'Merge Down',
          icon: 'merge',
          disabled: idx <= 0,
          action: () => mergeDown(layer.id),
        },
        { label: 'Flatten Visible Layers', icon: 'layers', action: flattenVisible },
        { label: 'Clear Layer', icon: 'eraser', action: handleClearLayer },
        {
          label: 'Delete Layer',
          icon: 'trash',
          danger: true,
          disabled: layers.length <= 1,
          action: () => deleteLayer(layer.id),
        },
      ],
    });
  };

  const openSwatchContextMenu = (e: React.MouseEvent, hex: string) => {
    e.preventDefault();
    e.stopPropagation();
    setCtxMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
        {
          label: 'Set as Primary Color',
          action: () => {
            setHexColor(hex);
            const [r, g, b] = hexToRgba(hex);
            setHsv(rgbToHsv(r, g, b));
          },
        },
        { label: 'Set as Secondary Color', action: () => setSecondaryHex(hex) },
        {
          label: 'Replace This Color on Layer',
          icon: 'palette',
          action: () => {
            const [tr, tg, tb] = hexToRgba(hex);
            const rep = hexToRgba(hexColor, Math.round((brushAlpha / 100) * 255));
            const active = layers.find((l) => l.id === activeLayerId);
            if (!active) return;
            pushUndo();
            setLayers((prev) =>
              prev.map((l) => {
                if (l.id !== activeLayerId) return l;
                const copy = new Uint8ClampedArray(l.data);
                for (let p = 0; p < width * height; p++) {
                  if (selection && !selection[p]) continue;
                  const i = p * 4;
                  if (l.alphaLock && copy[i + 3] === 0) continue;
                  if (copy[i + 3] > 0 && perceptualColorDistance(copy[i], copy[i + 1], copy[i + 2], tr, tg, tb) <= 4) {
                    copy[i] = rep[0]; copy[i + 1] = rep[1]; copy[i + 2] = rep[2];
                    if (!l.alphaLock) copy[i + 3] = rep[3];
                  }
                }
                return { ...l, data: copy };
              })
            );
          },
        },
        { divider: true },
        {
          label: `Copy Hex (${hex})`,
          icon: 'copy',
          action: () => void navigator.clipboard?.writeText(hex),
        },
        {
          label: 'Remove Swatch',
          icon: 'close',
          action: () => setHiddenSwatches((prev) => new Set(prev).add(hex)),
        },
      ],
    });
  };

  const handleHueWheelPick = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const dx = e.clientX - (rect.left + rect.width / 2);
    const dy = e.clientY - (rect.top + rect.height / 2);
    let deg = (Math.atan2(dy, dx) * 180) / Math.PI;
    if (deg < 0) deg += 360;
    const next: [number, number, number] = [deg, hsv[1], hsv[2]];
    setHsv(next);
    const [r, g, b] = hsvToRgb(next[0], next[1], next[2]);
    setHexColor(rgbaToHex(r, g, b));
  };

  const handleSvPick = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const s = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const v = Math.max(0, Math.min(1, 1 - (e.clientY - rect.top) / rect.height));
    const next: [number, number, number] = [hsv[0], s, v];
    setHsv(next);
    const [r, g, b] = hsvToRgb(next[0], next[1], next[2]);
    setHexColor(rgbaToHex(r, g, b));
  };

  const scalePx = zoom / 100;
  const displayW = width * scalePx;
  const displayH = height * scalePx;
  const activeLayer = layers.find((l) => l.id === activeLayerId);
  const selBounds = useMemo(() => getSelectionBounds(selection, width, height), [selection, width, height]);

  return (
    <div
      className="flex-1 min-h-0 flex"
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Left Vertical Grouped Tool Rail */}
      <div className="w-10 shrink-0 py-1.5 flex flex-col items-center gap-0.5 bg-[var(--bg-panel)] border-r border-[var(--border)] overflow-y-auto">
        {TOOL_GROUPS.map((group, gIdx) => (
          <React.Fragment key={gIdx}>
            {gIdx > 0 && <div className="w-5 h-px bg-[var(--border)] my-1" />}
            {group.map(([id, icon, label]) => (
              <ToolButton
                key={id}
                size="xs"
                variant="ghost"
                active={tool === id}
                title={label}
                onClick={() => setTool(id)}
                className="w-7 h-7 px-0"
              >
                <PixelIcon name={icon} size={16} />
              </ToolButton>
            ))}
          </React.Fragment>
        ))}

        <div className="w-5 h-px bg-[var(--border)] my-1" />

        <ToolButton size="xs" variant="ghost" active={mirrorX} title="Mirror X" onClick={() => setMirrorX((v) => !v)} className="w-7 h-7 px-0">
          <PixelIcon name="mirror-x" size={16} />
        </ToolButton>
        <ToolButton size="xs" variant="ghost" active={mirrorY} title="Mirror Y" onClick={() => setMirrorY((v) => !v)} className="w-7 h-7 px-0">
          <PixelIcon name="mirror-y" size={16} />
        </ToolButton>
        <ToolButton size="xs" variant="ghost" active={showGrid} title="1px Grid" onClick={() => setShowGrid((v) => !v)} className="w-7 h-7 px-0">
          <PixelIcon name="grid" size={16} />
        </ToolButton>
        <ToolButton size="xs" variant="ghost" active={showTile3x3} title="3×3 Seamless Tile Preview (T)" onClick={() => setShowTile3x3((v) => !v)} className="w-7 h-7 px-0">
          <PixelIcon name="tile" size={16} />
        </ToolButton>

        <div className="w-5 h-px bg-[var(--border)] my-1" />

        <ToolButton size="xs" variant="ghost" title="Undo (Ctrl+Z)" disabled={undoStack.length === 0} onClick={undo} className="w-7 h-7 px-0">
          <PixelIcon name="undo" size={16} />
        </ToolButton>
        <ToolButton size="xs" variant="ghost" title="Redo (Ctrl+Y)" disabled={redoStack.length === 0} onClick={redo} className="w-7 h-7 px-0">
          <PixelIcon name="redo" size={16} />
        </ToolButton>
      </div>

      {/* Center Viewport Column */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col">
        {/* Top Minecraft Utilities & Quick Transform Action Bar */}
        <div className="min-h-8 px-2 py-1 shrink-0 flex flex-wrap items-center justify-between gap-1.5 bg-[#121214] border-b border-[#2e2e33] text-[10px]">
          <div className="flex flex-wrap items-center gap-1">
            <ToolButton size="xs" variant="ghost" title="Flip Horizontal" onClick={handleFlipH}>
              <PixelIcon name="flip-h" size={16} />
              Flip H
            </ToolButton>
            <ToolButton size="xs" variant="ghost" title="Flip Vertical" onClick={handleFlipV}>
              <PixelIcon name="flip-v" size={16} />
              Flip V
            </ToolButton>
            <ToolButton size="xs" variant="ghost" disabled={width !== height} title={width === height ? 'Rotate 90° CW' : 'Square textures only'} onClick={handleRotateCW}>
              <PixelIcon name="rotate-cw" size={16} />
            </ToolButton>
            <ToolButton size="xs" variant="ghost" disabled={width !== height} title={width === height ? 'Rotate 90° CCW' : 'Square textures only'} onClick={handleRotateCCW}>
              <PixelIcon name="rotate-ccw" size={16} />
            </ToolButton>
            <ToolButton size="xs" variant="ghost" title="Center / Fit non-transparent bounds" onClick={handleCenterFit}>
              Fit
            </ToolButton>
            <ToolButton size="xs" variant="ghost" title="Clear active layer" onClick={handleClearLayer}>
              Clear
            </ToolButton>

            <span className="w-px h-4 bg-[var(--border)] mx-0.5" />

            <ToolButton size="xs" active={showTile3x3} title="3×3 Seamless Tile Preview (T)" onClick={() => setShowTile3x3((v) => !v)}>
              <PixelIcon name="tile" size={16} />
              3×3 Tile
            </ToolButton>
            <ToolButton size="xs" active={showWrapBar} title="Wrap-Around Offset Tool" onClick={() => setShowWrapBar((v) => !v)}>
              Wrap
            </ToolButton>
            <ToolButton size="xs" active={showOutlineBar} title="1px Auto-Outline Generator" onClick={() => setShowOutlineBar((v) => !v)}>
              <PixelIcon name="outline" size={16} />
              Outline
            </ToolButton>
            <ToolButton
              size="xs"
              active={showVanillaGhost}
              disabled={!vanillaImageData}
              title={vanillaImageData ? 'Toggle Vanilla Ghost / Onion-Skin Overlay' : 'No vanilla reference available'}
              onClick={() => setShowVanillaGhost((v) => !v)}
            >
              Ghost
            </ToolButton>
          </div>

          <div className="flex items-center gap-1.5">
            {selection && selBounds && (
              <span className="font-mono-tech text-[9px] text-[var(--accent)] px-1 border border-[var(--accent)]/40 rounded-[2px]">
                SEL {selBounds.maxX - selBounds.minX + 1}×{selBounds.maxY - selBounds.minY + 1}
              </span>
            )}
            <ToolButton
              size="xs"
              variant="ghost"
              active={rightClickMode === 'secondary'}
              title="Switch canvas right-click between Context Menu and Secondary Paint / Eyedrop"
              onClick={() => setRightClickMode((m) => (m === 'menu' ? 'secondary' : 'menu'))}
            >
              R-Click: {rightClickMode === 'menu' ? 'Menu' : 'Paint 2nd'}
            </ToolButton>
          </div>
        </div>

        {/* Optional Wrap Offset Micro-Bar */}
        {showWrapBar && (
          <div className="px-2.5 py-1.5 shrink-0 flex flex-wrap items-center gap-2 bg-[var(--bg-elevated)] border-b border-[var(--border)] text-[10px] font-mono-tech">
            <span className="text-[var(--text-muted)]">WRAP SHIFT</span>
            <label className="flex items-center gap-1">
              <span>X</span>
              <input type="number" value={wrapDx} onChange={(e) => setWrapDx(Number(e.target.value) || 0)} className="w-12 h-5 px-1 bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px]" />
            </label>
            <label className="flex items-center gap-1">
              <span>Y</span>
              <input type="number" value={wrapDy} onChange={(e) => setWrapDy(Number(e.target.value) || 0)} className="w-12 h-5 px-1 bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px]" />
            </label>
            <ToolButton size="xs" onClick={() => handleApplyWrap(wrapDx, wrapDy)}>Apply Shift</ToolButton>
            <ToolButton size="xs" variant="primary" onClick={() => handleApplyWrap(Math.floor(width / 2), Math.floor(height / 2))}>
              +½ W / +½ H
            </ToolButton>
          </div>
        )}

        {/* Optional 1px Auto-Outline Micro-Bar */}
        {showOutlineBar && (
          <div className="px-2.5 py-1.5 shrink-0 flex flex-wrap items-center gap-2 bg-[var(--bg-elevated)] border-b border-[var(--border)] text-[10px] font-mono-tech">
            <span className="text-[var(--text-muted)]">1PX OUTLINE</span>
            <span className="w-4 h-4 border border-[var(--border-strong)]" style={{ backgroundColor: hexColor }} title={`Outline color: ${hexColor}`} />
            <ToolButton size="xs" active={outlineMode === 'outer'} onClick={() => setOutlineMode('outer')}>Outer</ToolButton>
            <ToolButton size="xs" active={outlineMode === 'inner'} onClick={() => setOutlineMode('inner')}>Inner</ToolButton>
            <ToolButton size="xs" variant="primary" onClick={handleApplyOutline}>Apply 1px Outline</ToolButton>
          </div>
        )}

        {/* Optional Vanilla Ghost Opacity Micro-Bar */}
        {showVanillaGhost && vanillaImageData && (
          <div className="px-2.5 py-1 shrink-0 flex items-center gap-3 bg-[var(--bg-elevated)] border-b border-[var(--border)] text-[10px] font-mono-tech">
            <span className="text-[var(--text-muted)]">VANILLA GHOST</span>
            <input type="range" min={10} max={80} value={vanillaGhostOpacity} onChange={(e) => setVanillaGhostOpacity(Number(e.target.value))} className="studio-slider w-28" />
            <span className="text-[var(--text-primary)]">{vanillaGhostOpacity}%</span>
          </div>
        )}

        {/* Continuous Canvas Viewport */}
        <div
          ref={viewportRef}
          data-pixel-canvas="true"
          tabIndex={-1}
          onWheel={handleWheelZoom}
          onPointerUp={handleCanvasUp}
          onContextMenu={openCanvasContextMenu}
          onPointerLeave={() => {
            handleCanvasUp();
            onTelemetry({ cursorX: null, cursorY: null });
          }}
          className={`flex-1 min-w-0 min-h-0 relative overflow-hidden bg-[var(--bg-canvas)] flex items-center justify-center ${
            isPanning ? 'cursor-grab active:cursor-grabbing' : 'cursor-crosshair'
          }`}
        >
          {/* Floating Contextual Tool Options Bar */}
          <div className="absolute top-2 left-2 z-20 flex flex-wrap items-center gap-2 px-2 py-1 bg-[var(--bg-panel)] border border-[var(--border)] rounded-[2px]">
            {(tool === 'pencil' || tool === 'eraser' || tool === 'line' || tool === 'dither' || tool === 'dodge') && (() => {
              const maxBrushSize = tool === 'eraser' || width >= 64 || height >= 64 ? 16 : 8;
              const displayedSize = Math.min(maxBrushSize, brushSize);
              return (
                <div className="flex items-center gap-1.5 text-[10px] font-mono-tech text-[var(--text-muted)]">
                  <span>SIZE</span>
                  <input type="range" min={1} max={maxBrushSize} step={1} value={displayedSize} onChange={(e) => setBrushSize(Number(e.target.value))} className="studio-slider w-16" />
                  <span className="text-[var(--text-primary)]">{displayedSize}px</span>
                </div>
              );
            })()}
            {tool === 'pencil' && brushSize === 1 && (
              <ToolButton size="xs" active={pixelPerfect} title="Automatically remove L-shaped corner doubles during freehand strokes" onClick={() => setPixelPerfect((v) => !v)}>
                Pixel-Perfect
              </ToolButton>
            )}
            {tool === 'dodge' && (
              <span className="text-[10px] font-mono-tech text-[var(--text-muted)]">Click: Lighten · Shift: Darken</span>
            )}
            {tool === 'eraser' && (
              <div className="flex items-center gap-1.5 text-[10px] font-mono-tech text-[var(--text-muted)]">
                <span>OPAC</span>
                <input type="range" min={10} max={100} step={5} value={eraserStrength} onChange={(e) => setEraserStrength(Number(e.target.value))} className="studio-slider w-14" />
                <span className="text-[var(--text-primary)]">{eraserStrength}%</span>
              </div>
            )}
            {tool === 'wand' && (
              <>
                <div className="flex items-center gap-1.5 text-[10px] font-mono-tech text-[var(--text-muted)]">
                  <span>TOL</span>
                  <input type="range" min={0} max={120} value={wandTolerance} onChange={(e) => setWandTolerance(Number(e.target.value))} className="studio-slider w-14" />
                  <span className="text-[var(--text-primary)]">{wandTolerance}</span>
                </div>
                <ToolButton size="xs" active={wandContiguous} onClick={() => setWandContiguous((v) => !v)}>
                  {wandContiguous ? 'Contiguous' : 'Global'}
                </ToolButton>
              </>
            )}
            {tool === 'color-replace' && (
              <div className="flex items-center gap-1.5 text-[10px] font-mono-tech text-[var(--text-muted)]">
                <span>TOL</span>
                <input type="range" min={0} max={120} value={replaceTolerance} onChange={(e) => setReplaceTolerance(Number(e.target.value))} className="studio-slider w-14" />
                <span className="text-[var(--text-primary)]">{replaceTolerance}</span>
              </div>
            )}
            {tool === 'fill' && (
              <>
                <div className="flex items-center gap-1.5 text-[10px] font-mono-tech text-[var(--text-muted)]">
                  <span>TOL</span>
                  <input type="range" min={0} max={120} value={fillTolerance} onChange={(e) => setFillTolerance(Number(e.target.value))} className="studio-slider w-14" />
                  <span className="text-[var(--text-primary)]">{fillTolerance}</span>
                </div>
                <ToolButton size="xs" active={fillTransparent} onClick={() => setFillTransparent((v) => !v)}>
                  <PixelIcon name="checker" size={16} />
                  Transparent
                </ToolButton>
                <ToolButton size="xs" active={fillContiguous} onClick={() => setFillContiguous((v) => !v)}>
                  {fillContiguous ? 'Contiguous' : 'All'}
                </ToolButton>
              </>
            )}
            {tool === 'bg-remove' && !autoBgPreview && (
              <>
                <div className="flex items-center gap-1.5 text-[10px] font-mono-tech text-[var(--text-muted)]">
                  <span>TOL</span>
                  <input type="range" min={0} max={150} value={bgTolerance} onChange={(e) => setBgTolerance(Number(e.target.value))} className="studio-slider w-14" />
                  <span className="text-[var(--text-primary)] w-6">{bgTolerance}</span>
                </div>
                <ToolButton size="xs" active={bgContiguous} onClick={() => setBgContiguous((v) => !v)}>
                  {bgContiguous ? 'Contiguous' : 'All'}
                </ToolButton>
                <ToolButton size="xs" active={bgDefringe > 0} onClick={() => setBgDefringe((d) => (d > 0 ? 0 : 1))}>
                  Defringe {bgDefringe > 0 ? `${bgDefringe}px` : 'Off'}
                </ToolButton>
                <ToolButton size="xs" variant="primary" onClick={startAutoBgPreview}>
                  <PixelIcon name="wand" size={16} />
                  Auto Remove BG
                </ToolButton>
              </>
            )}
            {(tool === 'rect' || tool === 'ellipse') && (
              <ToolButton size="xs" active={rectFilled} onClick={() => setRectFilled((v) => !v)}>
                {rectFilled ? 'Filled' : 'Outline'}
              </ToolButton>
            )}
            {(initialHasZeroAlphaRgb || isEmissiveEyes) && (
              <ToolButton size="xs" active={revealZeroAlphaRgb} onClick={() => setRevealZeroAlphaRgb((v) => !v)}>
                <PixelIcon name={revealZeroAlphaRgb ? 'eye' : 'eye-off'} size={16} />
                Show Hidden RGB
              </ToolButton>
            )}
            <div className="flex items-center gap-1 text-[10px] font-mono-tech">
              <ToolButton
                size="xs"
                variant="ghost"
                onClick={() => {
                  const minZoom = width > 320 || height > 320 ? 25 : 100;
                  const n = Math.max(minZoom, zoom - (zoom <= 100 ? 25 : 100));
                  setZoom(n);
                  onTelemetry({ zoom: n });
                }}
              >
                <PixelIcon name="zoom-out" size={16} />
              </ToolButton>
              <span className="w-11 text-center text-[var(--text-primary)]">{zoom}%</span>
              <ToolButton
                size="xs"
                variant="ghost"
                onClick={() => {
                  const n = Math.min(3200, zoom + 100);
                  setZoom(n);
                  onTelemetry({ zoom: n });
                }}
              >
                <PixelIcon name="zoom-in" size={16} />
              </ToolButton>
            </div>
          </div>

          {/* 3×3 Seamless Tile Preview surrounding editable center tile */}
          <div
            className="relative"
            style={{
              width: displayW,
              height: displayH,
              transform: `translate(${pan.x}px, ${pan.y}px)`,
            }}
          >
            {showTile3x3 && compositeDataUrl && (
              <div
                className="pointer-events-none absolute grid grid-cols-3 grid-rows-3 opacity-80"
                style={{
                  width: displayW * 3,
                  height: displayH * 3,
                  left: -displayW,
                  top: -displayH,
                }}
              >
                {Array.from({ length: 9 }, (_, i) =>
                  i === 4 ? (
                    <div key={i} />
                  ) : (
                    <img
                      key={i}
                      src={compositeDataUrl}
                      alt=""
                      className="w-full h-full pixelated border border-[var(--accent)]/20"
                    />
                  )
                )}
              </div>
            )}

            {/* Active Editable Center Canvas */}
            <div className={`relative w-full h-full checkerboard border ${showTile3x3 ? 'border-[var(--accent)]' : 'border-[var(--border-strong)]'}`}>
              {showVanillaGhost && vanillaImageData && (
                <canvas
                  ref={ghostCanvasRef}
                  width={width}
                  height={height}
                  className="pointer-events-none absolute inset-0 w-full h-full pixelated"
                  style={{ opacity: vanillaGhostOpacity / 100 }}
                />
              )}
              <canvas
                ref={displayCanvasRef}
                width={width}
                height={height}
                onPointerDown={handleCanvasDown}
                onPointerMove={handleCanvasMove}
                onPointerLeave={() => onHoverPixel?.(null)}
                className="relative z-10 w-full h-full pixelated block"
              />
              <canvas
                ref={selectionCanvasRef}
                width={width}
                height={height}
                className="pointer-events-none absolute inset-0 z-20 w-full h-full pixelated"
              />
              {highlightUvRect && (
                <div
                  className="pointer-events-none absolute z-30 border border-dashed border-[#d99b38]"
                  style={{
                    left: `${highlightUvRect.x * scalePx}px`,
                    top: `${highlightUvRect.y * scalePx}px`,
                    width: `${highlightUvRect.w * scalePx}px`,
                    height: `${highlightUvRect.h * scalePx}px`,
                    backgroundColor: 'rgba(217, 155, 56, 0.14)',
                  }}
                >
                  {highlightUvRect.label && (
                    <span className="absolute -top-4 left-0 px-1 py-px bg-[#121214]/95 border border-[#d99b38]/60 font-mono-tech text-[9px] text-[#d99b38] whitespace-nowrap">
                      {highlightUvRect.label}
                    </span>
                  )}
                </div>
              )}
              {showGrid && scalePx >= 4 && (
                <div
                  className="pointer-events-none absolute inset-0 z-20"
                  style={{
                    backgroundImage:
                      'linear-gradient(to right, rgba(255,255,255,0.1) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.1) 1px, transparent 1px)',
                    backgroundSize: `${scalePx}px ${scalePx}px`,
                  }}
                />
              )}
            </div>
          </div>

          {/* Docked Live Auto Remove BG Preview Bar */}
          {autoBgPreview && (
            <div className="absolute bottom-2 left-2 right-2 z-20 px-3 py-2 flex flex-wrap items-center justify-between gap-2 bg-[var(--bg-panel)] border border-[var(--accent)]/80 rounded-[2px]">
              <div className="flex flex-wrap items-center gap-3 text-[10px] font-mono-tech">
                <span className="text-[var(--accent)]">REMOVED {autoBgPreview.removedCount.toLocaleString()} PX</span>
                <label className="flex items-center gap-1.5 text-[var(--text-muted)]">
                  <span>TOL</span>
                  <input type="range" min={0} max={150} value={bgTolerance} onChange={(e) => setBgTolerance(Number(e.target.value))} className="studio-slider w-20" />
                  <span className="text-[var(--text-primary)] w-6">{bgTolerance}</span>
                </label>
                <label className="flex items-center gap-1.5 text-[var(--text-muted)]">
                  <span>DEFRINGE</span>
                  <input type="range" min={0} max={2} step={1} value={bgDefringe} onChange={(e) => setBgDefringe(Number(e.target.value))} className="studio-slider w-12" />
                  <span className="text-[var(--text-primary)]">{bgDefringe}px</span>
                </label>
                <ToolButton size="xs" active={bgIncludeInterior} onClick={() => setBgIncludeInterior((v) => !v)}>
                  Interior Gaps
                </ToolButton>
              </div>
              <div className="flex items-center gap-1.5">
                <ToolButton size="xs" variant="ghost" onClick={cancelAutoBgPreview}>Cancel</ToolButton>
                <ToolButton size="xs" variant="primary" onClick={applyAutoBgPreview}>
                  <PixelIcon name="check" size={16} />
                  Apply
                </ToolButton>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Dockable Color & Layers Inspector Panels */}
      <DockablePanel id="color" title="Color">
        <div className="p-3 flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="inspector-heading">Color</span>
            <div className="flex items-center gap-1">
              <button type="button" onClick={swapPrimarySecondary} title="Swap Primary & Secondary (X)" className="px-1 h-4 font-mono-tech text-[9px] bg-[var(--bg-elevated)] border border-[var(--border)] hover:border-[var(--accent)] rounded-[2px] cursor-pointer">
                X Swap
              </button>
              <button type="button" onClick={resetPrimarySecondary} title="Reset to White / Black" className="px-1 h-4 font-mono-tech text-[9px] bg-[var(--bg-elevated)] border border-[var(--border)] hover:border-[var(--accent)] rounded-[2px] cursor-pointer">
                B/W
              </button>
            </div>
          </div>

          <div className="relative w-[128px] h-[128px] mx-auto">
            <canvas
              ref={hueRef}
              width={128}
              height={128}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                handleHueWheelPick(e);
              }}
              onPointerMove={(e) => {
                if (e.buttons === 1) handleHueWheelPick(e);
              }}
              className="w-[128px] h-[128px] cursor-crosshair"
            />
            <div
              ref={svRef}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                handleSvPick(e);
              }}
              onPointerMove={(e) => {
                if (e.buttons === 1) handleSvPick(e);
              }}
              className="absolute left-[29px] top-[29px] w-[70px] h-[70px] border border-black/70 cursor-crosshair"
              style={{
                backgroundColor: `hsl(${hsv[0]}, 100%, 50%)`,
                backgroundImage:
                  'linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent)',
              }}
            >
              <span
                className="pointer-events-none absolute w-2.5 h-2.5 -ml-[5px] -mt-[5px] border border-white rounded-[1px]"
                style={{
                  left: `${hsv[1] * 100}%`,
                  top: `${(1 - hsv[2]) * 100}%`,
                  boxShadow: '0 0 0 1px #000',
                }}
              />
            </div>
          </div>

          {/* Overlapping Primary & Secondary Swatches + Hex */}
          <div className="flex items-center gap-2">
            <div className="relative w-10 h-9 shrink-0">
              <button
                type="button"
                title={`Secondary color: ${secondaryHex}`}
                onClick={swapPrimarySecondary}
                className="absolute bottom-0 right-0 w-6 h-6 border border-[var(--border-strong)] cursor-pointer"
                style={{ backgroundColor: secondaryHex }}
              />
              <span
                className="absolute top-0 left-0 w-6 h-6 border border-white/80 checkerboard overflow-hidden z-10"
                title={brushAlpha === 0 ? 'Transparent (0% alpha)' : `Primary: ${hexColor} (${brushAlpha}% alpha)`}
              >
                <span className="absolute inset-0 block" style={{ backgroundColor: hexColor, opacity: brushAlpha / 100 }} />
              </span>
            </div>
            <input
              type="text"
              value={hexColor}
              onChange={(e) => {
                const val = e.target.value;
                setHexColor(val);
                if (/^#[0-9a-fA-F]{6}$/.test(val)) {
                  const [r, g, b] = hexToRgba(val);
                  setHsv(rgbToHsv(r, g, b));
                }
              }}
              className="font-mono-tech flex-1 h-7 px-2 text-xs bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px] outline-none focus:border-[var(--accent)]"
            />
          </div>

          <PrecisionSlider label="Alpha" value={brushAlpha} min={0} max={100} step={1} unit="%" labelWidth="w-10" onChange={setBrushAlpha} />
          <ToolButton size="xs" active={brushAlpha === 0} onClick={() => setBrushAlpha((a) => (a === 0 ? 100 : 0))} className="w-full">
            <PixelIcon name="checker" size={16} />
            {brushAlpha === 0 ? 'Transparent Active' : 'Transparent Brush / Fill'}
          </ToolButton>

          {extractedSwatches.length > 0 && (
            <div>
              <div className="text-[10px] text-[var(--text-muted)] uppercase tracking-wider mb-1">
                Texture Swatches
              </div>
              <div className="grid grid-cols-6 gap-1">
                {extractedSwatches.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    title={`${hex} (Right-click for options)`}
                    onClick={() => {
                      setHexColor(hex);
                      const [r, g, b] = hexToRgba(hex);
                      setHsv(rgbToHsv(r, g, b));
                    }}
                    onContextMenu={(e) => openSwatchContextMenu(e, hex)}
                    className="h-5 border border-[var(--border-strong)] cursor-pointer hover:border-[var(--accent)]"
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      </DockablePanel>

      {/* Upgraded Layer Stack */}
      <DockablePanel id="layers" title="Layers">
        <div className="p-3 flex flex-col gap-2 flex-1 min-h-0">
          <div className="flex items-center justify-between">
            <span className="inspector-heading">Layers</span>
            <div className="flex gap-1">
              <ToolButton size="xs" variant="ghost" title="Add Layer" onClick={addLayer} className="w-6 px-0">
                <PixelIcon name="plus" size={16} />
              </ToolButton>
              <ToolButton
                size="xs"
                variant="ghost"
                title="Merge Down"
                disabled={!activeLayer || layers[0]?.id === activeLayer.id}
                onClick={() => activeLayer && mergeDown(activeLayer.id)}
                className="w-6 px-0"
              >
                <PixelIcon name="merge" size={16} />
              </ToolButton>
              <ToolButton size="xs" variant="ghost" title="Flatten Visible Layers" onClick={flattenVisible} className="w-6 px-0">
                <PixelIcon name="layers" size={16} />
              </ToolButton>
            </div>
          </div>

          {activeLayer && (
            <div className="flex flex-col gap-1.5">
              <PrecisionSlider
                label="Opacity"
                value={activeLayer.opacity}
                min={0}
                max={100}
                unit="%"
                labelWidth="w-14"
                onChange={(val) =>
                  setLayers((prev) =>
                    prev.map((l) => (l.id === activeLayer.id ? { ...l, opacity: val } : l))
                  )
                }
              />
              <div className="flex items-center gap-1.5">
                <select
                  value={activeLayer.blendMode}
                  onChange={(e) =>
                    setLayers((prev) =>
                      prev.map((l) =>
                        l.id === activeLayer.id ? { ...l, blendMode: e.target.value as LayerBlendMode } : l
                      )
                    )
                  }
                  className="flex-1 h-6 px-1.5 text-[10px] bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px]"
                  title="Layer blend mode"
                >
                  {LAYER_BLEND_MODES.map((m) => (
                    <option key={m.id} value={m.id}>
                      Blend: {m.label}
                    </option>
                  ))}
                </select>
                <ToolButton
                  size="xs"
                  active={activeLayer.alphaLock}
                  title="Alpha Lock (paint strictly inside existing opaque pixels)"
                  onClick={() =>
                    setLayers((prev) =>
                      prev.map((l) =>
                        l.id === activeLayer.id ? { ...l, alphaLock: !l.alphaLock } : l
                      )
                    )
                  }
                >
                  <PixelIcon name={activeLayer.alphaLock ? 'lock' : 'unlock'} size={16} />
                </ToolButton>
              </div>
            </div>
          )}

          <div className="flex flex-col gap-1 overflow-auto">
            {[...layers].reverse().map((layer) => {
              const isAct = layer.id === activeLayerId;
              return (
                <div
                  key={layer.id}
                  onClick={() => setActiveLayerId(layer.id)}
                  onDoubleClick={() => {
                    setRenamingLayerId(layer.id);
                    setRenameDraft(layer.name);
                  }}
                  onContextMenu={(e) => openLayerContextMenu(e, layer)}
                  className={`px-1.5 py-1 flex items-center gap-1 border rounded-[2px] cursor-pointer text-[11px] ${
                    isAct
                      ? 'bg-[var(--accent-muted)] border-[var(--accent)] text-[var(--text-primary)]'
                      : 'bg-[var(--bg-elevated)] border-[var(--border)] text-[var(--text-secondary)]'
                  }`}
                >
                  <button
                    type="button"
                    title={layer.visible ? 'Hide layer' : 'Show layer'}
                    onClick={(e) => {
                      e.stopPropagation();
                      setLayers((prev) =>
                        prev.map((l) => (l.id === layer.id ? { ...l, visible: !l.visible } : l))
                      );
                    }}
                    className="p-0.5 hover:text-[var(--accent)] cursor-pointer"
                  >
                    <PixelIcon name={layer.visible ? 'eye' : 'eye-off'} size={16} className="scale-75" />
                  </button>
                  {renamingLayerId === layer.id ? (
                    <input
                      type="text"
                      autoFocus
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      onBlur={() => {
                        setLayers((prev) =>
                          prev.map((l) => (l.id === layer.id ? { ...l, name: renameDraft.trim() || l.name } : l))
                        );
                        setRenamingLayerId(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          setLayers((prev) =>
                            prev.map((l) => (l.id === layer.id ? { ...l, name: renameDraft.trim() || l.name } : l))
                          );
                          setRenamingLayerId(null);
                        } else if (e.key === 'Escape') {
                          setRenamingLayerId(null);
                        }
                      }}
                      className="flex-1 min-w-0 h-5 px-1 bg-[var(--bg-canvas)] border border-[var(--accent)] rounded-[2px] text-[10px] outline-none"
                    />
                  ) : (
                    <span className="flex-1 min-w-0 truncate">{layer.name}</span>
                  )}
                  {layer.alphaLock && (
                    <PixelIcon name="lock" size={16} className="scale-75 text-[var(--accent)] shrink-0" title="Alpha Locked" />
                  )}
                  <span className="font-mono-tech text-[9px] text-[var(--text-muted)]">
                    {layer.opacity}%
                  </span>
                  <button type="button" title="Move Up" onClick={(e) => { e.stopPropagation(); moveLayer(layer.id, 1); }} className="hover:text-[var(--accent)] cursor-pointer">
                    <PixelIcon name="chevron-up" size={16} className="scale-75" />
                  </button>
                  <button type="button" title="Move Down" onClick={(e) => { e.stopPropagation(); moveLayer(layer.id, -1); }} className="hover:text-[var(--accent)] cursor-pointer">
                    <PixelIcon name="chevron-down" size={16} className="scale-75" />
                  </button>
                  <button type="button" title="Delete" disabled={layers.length <= 1} onClick={(e) => { e.stopPropagation(); deleteLayer(layer.id); }} className="hover:text-[var(--danger)] disabled:opacity-30 cursor-pointer">
                    <PixelIcon name="trash" size={16} className="scale-75" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </DockablePanel>

      {ctxMenu && (
        <ContextMenu x={ctxMenu.x} y={ctxMenu.y} items={ctxMenu.items} onClose={() => setCtxMenu(null)} />
      )}
    </div>
  );
});

PixelArtCanvas.displayName = 'PixelArtCanvas';
