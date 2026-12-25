import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import {
  perceptualColorDistance,
  removeBorderBackground,
  removeColorAtPoint,
} from '../../../core/backgroundRemover';
import { ToolButton } from '../../ui/ToolButton';
import { PixelIcon } from '../../ui/PixelIcon';
import { PrecisionSlider } from '../../ui/PrecisionSlider';

export type DrawTool = 'pencil' | 'eraser' | 'eyedropper' | 'fill' | 'bg-remove' | 'line' | 'rect';

export interface PixelLayer {
  id: string;
  name: string;
  visible: boolean;
  opacity: number; // 0..100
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
  initialHasZeroAlphaRgb?: boolean;
  isEmissiveEyes?: boolean;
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

    if (!wroteFirstVisible && layerOp >= 0.999) {
      // Preserve base layer verbatim including alpha=0 RGB pixels (enderman_eyes.png, etc.)
      out.set(layer.data);
      wroteFirstVisible = true;
      continue;
    }

    wroteFirstVisible = true;
    const src = layer.data;
    for (let i = 0; i < expectedLen; i += 4) {
      const sa = (src[i + 3] / 255) * layerOp;
      const sr = src[i];
      const sg = src[i + 1];
      const sb = src[i + 2];

      if (sa <= 0) {
        // Only copy hidden alpha=0 RGB if destination is still completely empty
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
      out[i] = Math.round((sr * sa + out[i] * da * (1 - sa)) / outA);
      out[i + 1] = Math.round((sg * sa + out[i + 1] * da * (1 - sa)) / outA);
      out[i + 2] = Math.round((sb * sa + out[i + 2] * da * (1 - sa)) / outA);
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

export const PixelArtCanvas = forwardRef<PixelArtCanvasHandle, PixelArtCanvasProps>(({
  width,
  height,
  initialImageData,
  initialHasZeroAlphaRgb = false,
  isEmissiveEyes = false,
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
      data: extractMatchingLayerData(initialImageData, width, height),
    },
  ]);
  const [activeLayerId, setActiveLayerId] = useState('layer_base');

  const [tool, setTool] = useState<DrawTool>('pencil');
  const [brushSize, setBrushSize] = useState(1);
  const [brushAlpha, setBrushAlpha] = useState(100); // 0..100 (0 = pure transparency brush/fill)
  const [eraserStrength, setEraserStrength] = useState(100); // 10..100
  const [fillTolerance, setFillTolerance] = useState(0);
  const [fillTransparent, setFillTransparent] = useState(false);
  const [fillContiguous, setFillContiguous] = useState(true);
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
  const [mirrorX, setMirrorX] = useState(false);
  const [mirrorY, setMirrorY] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [rectFilled, setRectFilled] = useState(false);
  const [revealZeroAlphaRgb, setRevealZeroAlphaRgb] = useState(initialHasZeroAlphaRgb || isEmissiveEyes);

  const [zoom, setZoom] = useState(() =>
    Math.min(3200, Math.max(25, Math.round((320 / Math.max(1, width, height)) * 100)))
  );
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);

  const [hexColor, setHexColor] = useState('#d99b38');
  const [hsv, setHsv] = useState<[number, number, number]>(() => rgbToHsv(217, 155, 56));

  const [undoStack, setUndoStack] = useState<PixelLayer[][]>([]);
  const [redoStack, setRedoStack] = useState<PixelLayer[][]>([]);

  const viewportRef = useRef<HTMLDivElement>(null);
  const displayCanvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const panStartRef = useRef<{ x: number; y: number; origX: number; origY: number } | null>(null);
  const shapeStartRef = useRef<{ x: number; y: number } | null>(null);
  const previewBeforeShapeRef = useRef<Uint8ClampedArray | null>(null);
  const svRef = useRef<HTMLDivElement>(null);
  const hueRef = useRef<HTMLCanvasElement>(null);

  // Reset layers if dimensions or initialImageData identity changes
  useEffect(() => {
    const baseData = extractMatchingLayerData(initialImageData, width, height);
    const next: PixelLayer[] = [
      { id: 'layer_base', name: 'Base', visible: true, opacity: 100, data: baseData },
    ];
    setLayers(next);
    setActiveLayerId('layer_base');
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

    // Build visual display buffer (optionally revealing A=0 RGB pixels for emissive eyes)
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
    onCompositeChange(comp);
  }, [layers, width, height, revealZeroAlphaRgb, onCompositeChange]);

  // Extracted swatches from current texture
  const extractedSwatches = useMemo(() => {
    const counts = new Map<string, number>();
    const active = layers.find((l) => l.id === activeLayerId) ?? layers[0];
    if (!active) return [];
    const d = active.data;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 128) continue;
      const hex = rgbaToHex(d[i], d[i + 1], d[i + 2]);
      counts.set(hex, (counts.get(hex) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map(([hex]) => hex);
  }, [layers, activeLayerId]);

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

  // Expose imperative actions for PixelizeModal with full 50-step Undo/Redo support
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
            data: extractMatchingLayerData(imgData, width, height),
          },
        ]);
        setActiveLayerId(id);
      },
      addLayerWithUndo: (imgData: ImageData, name = 'Pixelized') => {
        pushUndo();
        let data = new Uint8ClampedArray(width * height * 4);
        if (imgData.width === width && imgData.height === height) {
          data = new Uint8ClampedArray(imgData.data);
        } else {
          // Resample cleanly into canvas dimensions via nearest-neighbor
          const srcCanvas = document.createElement('canvas');
          srcCanvas.width = imgData.width;
          srcCanvas.height = imgData.height;
          srcCanvas.getContext('2d')!.putImageData(imgData, 0, 0);
          const dstCanvas = document.createElement('canvas');
          dstCanvas.width = width;
          dstCanvas.height = height;
          const dctx = dstCanvas.getContext('2d')!;
          dctx.imageSmoothingEnabled = false;
          dctx.drawImage(srcCanvas, 0, 0, width, height);
          data = new Uint8ClampedArray(dctx.getImageData(0, 0, width, height).data);
        }
        const id = `layer_pix_${Date.now()}`;
        setLayers((prev) => [...prev, { id, name, visible: true, opacity: 100, data }]);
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

  // Keyboard shortcuts (Ctrl+Z / Ctrl+Y)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  const pickColorFromComposite = useCallback(
    (px: number, py: number) => {
      const comp = compositeLayersToCanvas(layers, width, height);
      const data = comp.getContext('2d')!.getImageData(px, py, 1, 1).data;
      if (data[3] === 0) return;
      const hex = rgbaToHex(data[0], data[1], data[2]);
      setHexColor(hex);
      setHsv(rgbToHsv(data[0], data[1], data[2]));
    },
    [layers, width, height]
  );

  const stampPixel = (
    buf: Uint8ClampedArray,
    x: number,
    y: number,
    rgba: [number, number, number, number],
    eraseRatio?: number,
    eraseSnapshot?: Uint8ClampedArray | null
  ) => {
    const half = Math.floor(brushSize / 2);
    const drawSingle = (cx: number, cy: number) => {
      for (let dy = 0; dy < brushSize; dy++) {
        for (let dx = 0; dx < brushSize; dx++) {
          const tx = cx - half + dx;
          const ty = cy - half + dy;
          if (tx < 0 || ty < 0 || tx >= width || ty >= height) continue;
          const idx = (ty * width + tx) * 4;
          if (eraseRatio !== undefined && eraseRatio < 1 && eraseSnapshot) {
            const origA = eraseSnapshot[idx + 3];
            const nextA = Math.max(0, Math.round(origA * (1 - eraseRatio)));
            if (nextA === 0) {
              buf[idx] = 0;
              buf[idx + 1] = 0;
              buf[idx + 2] = 0;
              buf[idx + 3] = 0;
            } else {
              buf[idx + 3] = nextA;
            }
          } else {
            buf[idx] = rgba[0];
            buf[idx + 1] = rgba[1];
            buf[idx + 2] = rgba[2];
            buf[idx + 3] = rgba[3];
          }
        }
      }
    };
    drawSingle(x, y);
    if (mirrorX) drawSingle(width - 1 - x, y);
    if (mirrorY) drawSingle(x, height - 1 - y);
    if (mirrorX && mirrorY) drawSingle(width - 1 - x, height - 1 - y);
  };

  const drawLine = (buf: Uint8ClampedArray, x0: number, y0: number, x1: number, y1: number, rgba: [number, number, number, number]) => {
    let cx = x0, cy = y0;
    const dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1;
    const dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    while (true) {
      stampPixel(buf, cx, cy, rgba);
      if (cx === x1 && cy === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; cx += sx; }
      if (e2 <= dx) { err += dx; cy += sy; }
    }
  };

  const drawRect = (buf: Uint8ClampedArray, x0: number, y0: number, x1: number, y1: number, rgba: [number, number, number, number]) => {
    const minX = Math.max(0, Math.min(x0, x1));
    const maxX = Math.min(width - 1, Math.max(x0, x1));
    const minY = Math.max(0, Math.min(y0, y1));
    const maxY = Math.min(height - 1, Math.max(y0, y1));
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        if (!rectFilled && x !== minX && x !== maxX && y !== minY && y !== maxY) continue;
        const idx = (y * width + x) * 4;
        buf[idx] = rgba[0];
        buf[idx + 1] = rgba[1];
        buf[idx + 2] = rgba[2];
        buf[idx + 3] = rgba[3];
      }
    }
  };

  const floodFill = (
    buf: Uint8ClampedArray,
    sx: number,
    sy: number,
    rgba: [number, number, number, number],
    contiguous: boolean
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
        const idx = pIdx * 4;
        if (!matches(idx)) continue;
        buf[idx] = rgba[0];
        buf[idx + 1] = rgba[1];
        buf[idx + 2] = rgba[2];
        buf[idx + 3] = rgba[3];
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
      const idx = pIdx * 4;
      if (!matches(idx)) continue;
      visited[pIdx] = 1;
      buf[idx] = rgba[0];
      buf[idx + 1] = rgba[1];
      buf[idx + 2] = rgba[2];
      buf[idx + 3] = rgba[3];
      stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
    }
  };

  // Restore original layer data when cancelling/leaving Auto BG preview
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
    const originalData = autoBgPreviewRef.current?.layerId === active.id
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
    setAutoBgPreview({
      layerId: active.id,
      originalData,
      removedCount: result.removedCount,
    });
  }, [layers, activeLayerId, width, height, bgTolerance, bgIncludeInterior, bgDefringe]);

  // Live-update Auto BG preview when tolerance/defringe/interior toggles change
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
    setAutoBgPreview((prev) =>
      prev ? { ...prev, removedCount: result.removedCount } : null
    );
  }, [bgTolerance, bgIncludeInterior, bgDefringe, width, height]);

  // If user switches away from bg-remove while previewing, restore original layer pixels
  useEffect(() => {
    if (tool !== 'bg-remove' && autoBgPreviewRef.current) {
      cancelAutoBgPreview();
    }
  }, [tool, cancelAutoBgPreview]);

  const getActivePaintRgba = useCallback((): [number, number, number, number] => {
    if (tool === 'eraser' || brushAlpha === 0) return [0, 0, 0, 0];
    return hexToRgba(hexColor, Math.round((brushAlpha / 100) * 255));
  }, [tool, brushAlpha, hexColor]);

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
    const { x, y } = getPixelCoords(e);
    if (e.altKey || tool === 'eyedropper') {
      pickColorFromComposite(x, y);
      return;
    }

    const activeIdx = layers.findIndex((l) => l.id === activeLayerId);
    if (activeIdx === -1) return;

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
    const rgba = getActivePaintRgba();

    if (tool === 'fill') {
      const fillRgba: [number, number, number, number] = fillTransparent ? [0, 0, 0, 0] : rgba;
      setLayers((prev) =>
        prev.map((l) => {
          if (l.id !== activeLayerId) return l;
          const copy = new Uint8ClampedArray(l.data);
          floodFill(copy, x, y, fillRgba, fillContiguous);
          return { ...l, data: copy };
        })
      );
      drawingRef.current = false;
      return;
    }

    if (tool === 'line' || tool === 'rect') {
      shapeStartRef.current = { x, y };
      previewBeforeShapeRef.current = new Uint8ClampedArray(layers[activeIdx].data);
      return;
    }

    const isSoftEraser = tool === 'eraser' && eraserStrength < 100;
    const snap = isSoftEraser ? new Uint8ClampedArray(layers[activeIdx].data) : null;
    eraseSnapshotRef.current = snap;

    setLayers((prev) =>
      prev.map((l) => {
        if (l.id !== activeLayerId) return l;
        const copy = new Uint8ClampedArray(l.data);
        stampPixel(copy, x, y, rgba, isSoftEraser ? eraserStrength / 100 : undefined, snap);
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

    if (!drawingRef.current) return;
    const rgba = getActivePaintRgba();

    if ((tool === 'line' || tool === 'rect') && shapeStartRef.current && previewBeforeShapeRef.current) {
      const start = shapeStartRef.current;
      const base = previewBeforeShapeRef.current;
      setLayers((prev) =>
        prev.map((l) => {
          if (l.id !== activeLayerId) return l;
          const copy = new Uint8ClampedArray(base);
          if (tool === 'line') drawLine(copy, start.x, start.y, x, y, rgba);
          else drawRect(copy, start.x, start.y, x, y, rgba);
          return { ...l, data: copy };
        })
      );
      return;
    }

    if (tool === 'pencil' || tool === 'eraser') {
      const isSoftEraser = tool === 'eraser' && eraserStrength < 100;
      const snap = eraseSnapshotRef.current;
      setLayers((prev) =>
        prev.map((l) => {
          if (l.id !== activeLayerId) return l;
          const copy = new Uint8ClampedArray(l.data);
          stampPixel(copy, x, y, rgba, isSoftEraser ? eraserStrength / 100 : undefined, snap);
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
    setLayers((prev) => [...prev, { id, name: `Layer ${prev.length + 1}`, visible: true, opacity: 100, data: new Uint8ClampedArray(width * height * 4) }]);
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
    const mergedCanvas = compositeLayersToCanvas([lower, upper], width, height);
    const mergedData = mergedCanvas.getContext('2d')!.getImageData(0, 0, width, height).data;
    const next = layers.filter((_, i) => i !== idx).map((l, i) => (i === idx - 1 ? { ...l, opacity: 100, data: new Uint8ClampedArray(mergedData) } : l));
    setLayers(next);
    setActiveLayerId(lower.id);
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

  const scalePx = (zoom / 100);
  const displayW = width * scalePx;
  const displayH = height * scalePx;
  const activeLayer = layers.find((l) => l.id === activeLayerId);

  return (
    <div className="flex-1 min-h-0 flex">
      {/* Left Vertical Tool Dock */}
      <div className="w-10 shrink-0 py-2 flex flex-col items-center gap-1 bg-[var(--bg-panel)] border-r border-[var(--border)]">
        {(
          [
            ['pencil', 'pencil', 'Pencil'],
            ['eraser', 'eraser', 'Eraser'],
            ['eyedropper', 'pipette', 'Eyedropper (Alt+Click)'],
            ['fill', 'fill', 'Flood Fill'],
            ['bg-remove', 'wand', 'Background Remover (Click region or Auto Remove)'],
            ['line', 'line', 'Line'],
            ['rect', 'rect', 'Rectangle'],
          ] as [DrawTool, Parameters<typeof PixelIcon>[0]['name'], string][]
        ).map(([id, icon, label]) => (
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

        <div className="w-5 h-px bg-[var(--border)] my-1" />

        <ToolButton
          size="xs"
          variant="ghost"
          active={mirrorX}
          title="Mirror X"
          onClick={() => setMirrorX((v) => !v)}
          className="w-7 h-7 px-0"
        >
          <PixelIcon name="mirror-x" size={16} />
        </ToolButton>
        <ToolButton
          size="xs"
          variant="ghost"
          active={mirrorY}
          title="Mirror Y"
          onClick={() => setMirrorY((v) => !v)}
          className="w-7 h-7 px-0"
        >
          <PixelIcon name="mirror-y" size={16} />
        </ToolButton>
        <ToolButton
          size="xs"
          variant="ghost"
          active={showGrid}
          title="1px Grid"
          onClick={() => setShowGrid((v) => !v)}
          className="w-7 h-7 px-0"
        >
          <PixelIcon name="grid" size={16} />
        </ToolButton>

        <div className="w-5 h-px bg-[var(--border)] my-1" />

        <ToolButton size="xs" variant="ghost" title="Undo (Ctrl+Z)" disabled={undoStack.length === 0} onClick={undo} className="w-7 h-7 px-0">
          <PixelIcon name="undo" size={16} />
        </ToolButton>
        <ToolButton size="xs" variant="ghost" title="Redo (Ctrl+Y)" disabled={redoStack.length === 0} onClick={redo} className="w-7 h-7 px-0">
          <PixelIcon name="redo" size={16} />
        </ToolButton>
      </div>

      {/* Center Continuous Canvas Viewport */}
      <div
        ref={viewportRef}
        onWheel={handleWheelZoom}
        onPointerUp={handleCanvasUp}
        onPointerLeave={() => {
          handleCanvasUp();
          onTelemetry({ cursorX: null, cursorY: null });
        }}
        className={`flex-1 min-w-0 min-h-0 relative overflow-hidden bg-[var(--bg-canvas)] flex items-center justify-center ${
          isPanning ? 'cursor-grab active:cursor-grabbing' : 'cursor-crosshair'
        }`}
      >
        {/* Top floating inline tool bar */}
        <div className="absolute top-2 left-2 z-20 flex flex-wrap items-center gap-2 px-2 py-1 bg-[var(--bg-panel)] border border-[var(--border)] rounded-[2px]">
          {(tool === 'pencil' || tool === 'eraser' || tool === 'line') && (() => {
            const maxBrushSize = tool === 'eraser' || width >= 64 || height >= 64 ? 16 : 8;
            const displayedSize = Math.min(maxBrushSize, brushSize);
            return (
              <div className="flex items-center gap-1.5 text-[10px] font-mono-tech text-[var(--text-muted)]">
                <span>SIZE</span>
                <input
                  type="range"
                  min={1}
                  max={maxBrushSize}
                  step={1}
                  value={displayedSize}
                  onChange={(e) => setBrushSize(Number(e.target.value))}
                  className="studio-slider w-16"
                />
                <span className="text-[var(--text-primary)]">{displayedSize}px</span>
              </div>
            );
          })()}
          {tool === 'eraser' && (
            <div className="flex items-center gap-1.5 text-[10px] font-mono-tech text-[var(--text-muted)]">
              <span>OPAC</span>
              <input
                type="range"
                min={10}
                max={100}
                step={5}
                value={eraserStrength}
                onChange={(e) => setEraserStrength(Number(e.target.value))}
                className="studio-slider w-14"
              />
              <span className="text-[var(--text-primary)]">{eraserStrength}%</span>
            </div>
          )}
          {tool === 'fill' && (
            <>
              <div className="flex items-center gap-1.5 text-[10px] font-mono-tech text-[var(--text-muted)]">
                <span>TOL</span>
                <input
                  type="range"
                  min={0}
                  max={120}
                  value={fillTolerance}
                  onChange={(e) => setFillTolerance(Number(e.target.value))}
                  className="studio-slider w-16"
                />
                <span className="text-[var(--text-primary)]">{fillTolerance}</span>
              </div>
              <ToolButton
                size="xs"
                active={fillTransparent}
                title="Flood-fill region directly to transparency"
                onClick={() => setFillTransparent((v) => !v)}
              >
                <PixelIcon name="checker" size={16} />
                Transparent
              </ToolButton>
              <ToolButton
                size="xs"
                active={fillContiguous}
                title="Toggle contiguous flood fill vs all matching pixels"
                onClick={() => setFillContiguous((v) => !v)}
              >
                {fillContiguous ? 'Contiguous' : 'All'}
              </ToolButton>
            </>
          )}
          {tool === 'bg-remove' && !autoBgPreview && (
            <>
              <div className="flex items-center gap-1.5 text-[10px] font-mono-tech text-[var(--text-muted)]">
                <span>TOL</span>
                <input
                  type="range"
                  min={0}
                  max={150}
                  value={bgTolerance}
                  onChange={(e) => setBgTolerance(Number(e.target.value))}
                  className="studio-slider w-16"
                />
                <span className="text-[var(--text-primary)] w-6">{bgTolerance}</span>
              </div>
              <ToolButton
                size="xs"
                active={bgContiguous}
                title="Click removes connected region vs all matching pixels"
                onClick={() => setBgContiguous((v) => !v)}
              >
                {bgContiguous ? 'Contiguous' : 'All'}
              </ToolButton>
              <ToolButton
                size="xs"
                active={bgDefringe > 0}
                title="Clear anti-aliased edge halo pixels"
                onClick={() => setBgDefringe((d) => (d > 0 ? 0 : 1))}
              >
                Defringe {bgDefringe > 0 ? `${bgDefringe}px` : 'Off'}
              </ToolButton>
              <ToolButton
                size="xs"
                variant="primary"
                title="Detect outer border background color and preview removal live"
                onClick={startAutoBgPreview}
              >
                <PixelIcon name="wand" size={16} />
                Auto Remove BG
              </ToolButton>
            </>
          )}
          {tool === 'rect' && (
            <ToolButton size="xs" active={rectFilled} onClick={() => setRectFilled((v) => !v)}>
              {rectFilled ? 'Filled' : 'Outline'}
            </ToolButton>
          )}
          {(initialHasZeroAlphaRgb || isEmissiveEyes) && (
            <ToolButton
              size="xs"
              active={revealZeroAlphaRgb}
              title="Visually show hidden RGB pixels stored at alpha=0 (additive emissive eyes like enderman_eyes.png)"
              onClick={() => setRevealZeroAlphaRgb((v) => !v)}
            >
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
                const step = zoom <= 100 ? 25 : 100;
                const n = Math.max(minZoom, zoom - step);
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

        {/* Canvas surface */}
        <div
          className="relative checkerboard border border-[var(--border-strong)]"
          style={{
            width: displayW,
            height: displayH,
            transform: `translate(${pan.x}px, ${pan.y}px)`,
          }}
        >
          <canvas
            ref={displayCanvasRef}
            width={width}
            height={height}
            onPointerDown={handleCanvasDown}
            onPointerMove={handleCanvasMove}
            className="w-full h-full pixelated block"
          />
          {showGrid && scalePx >= 4 && (
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                backgroundImage:
                  'linear-gradient(to right, rgba(255,255,255,0.1) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.1) 1px, transparent 1px)',
                backgroundSize: `${scalePx}px ${scalePx}px`,
              }}
            />
          )}
        </div>

        {/* Docked Live Auto Remove BG Preview Bar */}
        {autoBgPreview && (
          <div className="absolute bottom-2 left-2 right-2 z-20 px-3 py-2 flex flex-wrap items-center justify-between gap-2 bg-[var(--bg-panel)] border border-[var(--accent)]/80 rounded-[2px]">
            <div className="flex flex-wrap items-center gap-3 text-[10px] font-mono-tech">
              <span className="text-[var(--accent)]">
                REMOVED {autoBgPreview.removedCount.toLocaleString()} PX
              </span>
              <label className="flex items-center gap-1.5 text-[var(--text-muted)]">
                <span>TOL</span>
                <input
                  type="range"
                  min={0}
                  max={150}
                  value={bgTolerance}
                  onChange={(e) => setBgTolerance(Number(e.target.value))}
                  className="studio-slider w-20"
                />
                <span className="text-[var(--text-primary)] w-6">{bgTolerance}</span>
              </label>
              <label className="flex items-center gap-1.5 text-[var(--text-muted)]">
                <span>DEFRINGE</span>
                <input
                  type="range"
                  min={0}
                  max={2}
                  step={1}
                  value={bgDefringe}
                  onChange={(e) => setBgDefringe(Number(e.target.value))}
                  className="studio-slider w-12"
                />
                <span className="text-[var(--text-primary)]">{bgDefringe}px</span>
              </label>
              <ToolButton
                size="xs"
                active={bgIncludeInterior}
                title="Also remove enclosed interior pockets matching the background color"
                onClick={() => setBgIncludeInterior((v) => !v)}
              >
                Interior Gaps
              </ToolButton>
            </div>
            <div className="flex items-center gap-1.5">
              <ToolButton size="xs" variant="ghost" onClick={cancelAutoBgPreview}>
                Cancel
              </ToolButton>
              <ToolButton size="xs" variant="primary" onClick={applyAutoBgPreview}>
                <PixelIcon name="check" size={16} />
                Apply
              </ToolButton>
            </div>
          </div>
        )}
      </div>

      {/* Right Inspector: Color + Layers */}
      <aside className="w-[240px] shrink-0 h-full overflow-auto bg-[var(--bg-panel)] border-l border-[var(--border)] flex flex-col divide-y divide-[var(--border)]">
        {/* Color Wheel */}
        <div className="p-3 flex flex-col gap-2">
          <div className="inspector-heading">Color</div>
          <div className="relative w-[136px] h-[136px] mx-auto">
            <canvas
              ref={hueRef}
              width={136}
              height={136}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                handleHueWheelPick(e);
              }}
              onPointerMove={(e) => {
                if (e.buttons === 1) handleHueWheelPick(e);
              }}
              className="w-[136px] h-[136px] cursor-crosshair"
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
              className="absolute left-[31px] top-[31px] w-[74px] h-[74px] border border-black/70 cursor-crosshair"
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

          <div className="flex items-center gap-2">
            <span
              className="w-7 h-7 shrink-0 border border-[var(--border-strong)] relative checkerboard overflow-hidden"
              title={brushAlpha === 0 ? 'Transparent (0% alpha)' : `${hexColor} (${brushAlpha}% alpha)`}
            >
              <span
                className="absolute inset-0 block"
                style={{ backgroundColor: hexColor, opacity: brushAlpha / 100 }}
              />
            </span>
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

          <div className="flex flex-col gap-1.5">
            <PrecisionSlider
              label="Alpha"
              value={brushAlpha}
              min={0}
              max={100}
              step={1}
              unit="%"
              labelWidth="w-10"
              onChange={setBrushAlpha}
            />
            <ToolButton
              size="xs"
              active={brushAlpha === 0}
              title="Toggle 0% alpha transparent brush & fill"
              onClick={() => setBrushAlpha((a) => (a === 0 ? 100 : 0))}
              className="w-full"
            >
              <PixelIcon name="checker" size={16} />
              {brushAlpha === 0 ? 'Transparent Active' : 'Transparent Brush / Fill'}
            </ToolButton>
          </div>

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
                    title={hex}
                    onClick={() => {
                      setHexColor(hex);
                      const [r, g, b] = hexToRgba(hex);
                      setHsv(rgbToHsv(r, g, b));
                    }}
                    className="h-5 border border-[var(--border-strong)] cursor-pointer hover:border-[var(--accent)]"
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Layer Stack */}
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
            </div>
          </div>

          {activeLayer && (
            <PrecisionSlider
              label="Opacity"
              value={activeLayer.opacity}
              min={0}
              max={100}
              unit="%"
              labelWidth="w-12"
              onChange={(val) =>
                setLayers((prev) =>
                  prev.map((l) => (l.id === activeLayer.id ? { ...l, opacity: val } : l))
                )
              }
            />
          )}

          <div className="flex flex-col gap-1 overflow-auto">
            {[...layers].reverse().map((layer) => {
              const isAct = layer.id === activeLayerId;
              return (
                <div
                  key={layer.id}
                  onClick={() => setActiveLayerId(layer.id)}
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
                  <span className="flex-1 min-w-0 truncate">{layer.name}</span>
                  <span className="font-mono-tech text-[9px] text-[var(--text-muted)]">
                    {layer.opacity}%
                  </span>
                  <button
                    type="button"
                    title="Move Up"
                    onClick={(e) => { e.stopPropagation(); moveLayer(layer.id, 1); }}
                    className="hover:text-[var(--accent)] cursor-pointer"
                  >
                    <PixelIcon name="chevron-up" size={16} className="scale-75" />
                  </button>
                  <button
                    type="button"
                    title="Move Down"
                    onClick={(e) => { e.stopPropagation(); moveLayer(layer.id, -1); }}
                    className="hover:text-[var(--accent)] cursor-pointer"
                  >
                    <PixelIcon name="chevron-down" size={16} className="scale-75" />
                  </button>
                  <button
                    type="button"
                    title="Duplicate"
                    onClick={(e) => { e.stopPropagation(); duplicateLayer(layer.id); }}
                    className="hover:text-[var(--accent)] cursor-pointer"
                  >
                    <PixelIcon name="copy" size={16} className="scale-75" />
                  </button>
                  <button
                    type="button"
                    title="Delete"
                    disabled={layers.length <= 1}
                    onClick={(e) => { e.stopPropagation(); deleteLayer(layer.id); }}
                    className="hover:text-[var(--danger)] disabled:opacity-30 cursor-pointer"
                  >
                    <PixelIcon name="trash" size={16} className="scale-75" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </aside>
    </div>
  );
});

PixelArtCanvas.displayName = 'PixelArtCanvas';
