/**
 * Pure utilities & metadata extraction for PackItUp's Clipchamp-style Media Bin.
 * Strictly isolated from resource pack exports, Push to Game, validation, and progress stats.
 */

export const MEDIA_BIN_MIME = 'application/x-packitup-media-id';
export const MEDIA_BIN_PAYLOAD_MIME = 'application/x-packitup-media-payload';
export const MEDIA_BIN_SCOPE_KEY = 'packitup:media-bin-scope:v1';

export const IMAGE_BIN_EXTS = ['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.gif'];
export const AUDIO_BIN_EXTS = ['.mp3', '.wav', '.ogg', '.flac', '.m4a'];
export const VIDEO_BIN_EXTS = ['.mp4', '.webm', '.mov', '.mkv', '.m4v'];

export const MEDIA_BIN_ACCEPT =
  '.png,.jpg,.jpeg,.webp,.bmp,.gif,.mp3,.wav,.ogg,.flac,.m4a,.mp4,.webm,.mov,.mkv,.m4v,image/*,audio/*,video/*';

export type MediaBinKind = 'image' | 'audio' | 'video';
export type MediaBinScope = 'project' | 'global';

export interface MediaBinDragPayload {
  itemId: string;
  inSec?: number;
  outSec?: number;
  useSlice?: boolean;
}

export interface MediaBinItem {
  id: string;
  scope: MediaBinScope;
  projectId: string | null;
  name: string;
  originalFileName: string;
  kind: MediaBinKind;
  mimeType: string;
  sizeBytes: number;
  width?: number;
  height?: number;
  durationSec?: number;
  thumbnailDataUrl?: string;
  waveformPeaks?: number[];
  /** Stored only in Web Browser Mode (IDB blob). Undefined for Electron native file references. */
  blob?: Blob;
  /** Stored only in Windows .exe (Electron Mode) for zero RAM/copy bloat. */
  nativePath?: string;
  missing?: boolean;
  parentId?: string;
  inSec?: number;
  outSec?: number;
  createdAt: number;
}

export interface MediaBinEditorAction {
  seq: number;
  itemId: string;
  mode: 'default' | 'slice' | 'pixelize';
  inSec?: number;
  outSec?: number;
  targetPath?: string;
}

export interface ExtractedMediaMetadata {
  width?: number;
  height?: number;
  durationSec?: number;
  thumbnailDataUrl?: string;
  waveformPeaks?: number[];
}

export function getMediaExtLower(fileName: string): string {
  const clean = fileName.trim().toLowerCase();
  const dot = clean.lastIndexOf('.');
  return dot >= 0 ? clean.slice(dot) : '';
}

export function classifyMediaKind(fileName: string, mimeType = ''): MediaBinKind | null {
  const ext = getMediaExtLower(fileName);
  if (IMAGE_BIN_EXTS.includes(ext)) return 'image';
  if (AUDIO_BIN_EXTS.includes(ext)) return 'audio';
  if (VIDEO_BIN_EXTS.includes(ext)) return 'video';

  const mime = mimeType.toLowerCase();
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('audio/')) return 'audio';
  if (mime.startsWith('video/')) return 'video';
  return null;
}

export function guessMediaMimeType(fileName: string): string {
  const ext = getMediaExtLower(fileName);
  switch (ext) {
    case '.png':
      return 'image/png';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.webp':
      return 'image/webp';
    case '.bmp':
      return 'image/bmp';
    case '.gif':
      return 'image/gif';
    case '.mp3':
      return 'audio/mpeg';
    case '.wav':
      return 'audio/wav';
    case '.ogg':
      return 'audio/ogg';
    case '.flac':
      return 'audio/flac';
    case '.m4a':
      return 'audio/mp4';
    case '.mp4':
    case '.m4v':
      return 'video/mp4';
    case '.webm':
      return 'video/webm';
    case '.mov':
      return 'video/quicktime';
    case '.mkv':
      return 'video/x-matroska';
    default:
      return 'application/octet-stream';
  }
}

export function formatMediaDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00.0';
  const clamped = Math.max(0, seconds);
  const mins = Math.floor(clamped / 60);
  const secs = Math.floor(clamped % 60);
  const tenths = Math.floor((clamped - Math.floor(clamped)) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function clampSliceRange(
  inSec: number,
  outSec: number,
  durationSec: number
): { inSec: number; outSec: number } {
  if (!Number.isFinite(durationSec) || durationSec <= 0) {
    return { inSec: 0, outSec: 0 };
  }
  const minWindow = Math.min(0.05, durationSec);
  let start = Number.isFinite(inSec) ? Math.max(0, Math.min(durationSec - minWindow, inSec)) : 0;
  let end = Number.isFinite(outSec) ? Math.max(minWindow, Math.min(durationSec, outSec)) : durationSec;
  if (end - start < minWindow) {
    if (start + minWindow <= durationSec) {
      end = start + minWindow;
    } else {
      start = Math.max(0, end - minWindow);
    }
  }
  return {
    inSec: Number(start.toFixed(3)),
    outSec: Number(end.toFixed(3)),
  };
}

export function computeWaveformPeaks(channelData: Float32Array, barCount = 64): number[] {
  const safeBars = Math.max(8, Math.min(256, Math.round(barCount)));
  if (!channelData || channelData.length === 0) {
    return new Array(safeBars).fill(0);
  }
  const blockSize = Math.max(1, Math.floor(channelData.length / safeBars));
  const raw = new Array<number>(safeBars).fill(0);
  let maxPeak = 0;
  for (let i = 0; i < safeBars; i++) {
    const start = i * blockSize;
    const end = i === safeBars - 1 ? channelData.length : Math.min(channelData.length, start + blockSize);
    let peak = 0;
    const stride = Math.max(1, Math.floor((end - start) / 256));
    for (let j = start; j < end; j += stride) {
      const a = Math.abs(channelData[j]);
      if (a > peak) peak = a;
    }
    raw[i] = peak;
    if (peak > maxPeak) maxPeak = peak;
  }
  if (maxPeak <= 0.0001) return raw;
  return raw.map((v) => Number((v / maxPeak).toFixed(3)));
}

export function sliceWaveformPeaks(
  peaks: number[] | undefined,
  totalDuration: number,
  inSec: number,
  outSec: number
): number[] | undefined {
  if (!peaks || peaks.length === 0 || !Number.isFinite(totalDuration) || totalDuration <= 0) {
    return peaks;
  }
  const sRatio = Math.max(0, Math.min(1, inSec / totalDuration));
  const eRatio = Math.max(sRatio, Math.min(1, outSec / totalDuration));
  const sIdx = Math.floor(sRatio * peaks.length);
  const eIdx = Math.max(sIdx + 1, Math.ceil(eRatio * peaks.length));
  const sub = peaks.slice(sIdx, eIdx);
  if (sub.length === 0) return peaks;
  return sub;
}

export function sliceAudioBufferRange(
  source: AudioBuffer,
  inSec: number,
  outSec: number
): AudioBuffer {
  const { inSec: safeIn, outSec: safeOut } = clampSliceRange(inSec, outSec, source.duration);
  const sr = source.sampleRate;
  const startFrame = Math.max(0, Math.min(source.length - 1, Math.floor(safeIn * sr)));
  const endFrame = Math.max(startFrame + 1, Math.min(source.length, Math.ceil(safeOut * sr)));
  const frameCount = Math.max(1, endFrame - startFrame);

  const sliced = new AudioBuffer({
    length: frameCount,
    numberOfChannels: source.numberOfChannels,
    sampleRate: sr,
  });

  for (let ch = 0; ch < source.numberOfChannels; ch++) {
    const src = source.getChannelData(ch);
    const dst = sliced.getChannelData(ch);
    dst.set(src.subarray(startFrame, endFrame));
  }

  return sliced;
}

export function hasMediaBinDrag(dt: DataTransfer | null | undefined): boolean {
  if (!dt) return false;
  return dt.types.includes(MEDIA_BIN_MIME) || dt.types.includes(MEDIA_BIN_PAYLOAD_MIME);
}

export function parseMediaBinDrag(dt: DataTransfer | null | undefined): MediaBinDragPayload | null {
  if (!dt) return null;
  const rawPayload = dt.getData(MEDIA_BIN_PAYLOAD_MIME);
  if (rawPayload) {
    try {
      const parsed = JSON.parse(rawPayload) as Partial<MediaBinDragPayload>;
      if (typeof parsed.itemId === 'string' && parsed.itemId) {
        return {
          itemId: parsed.itemId,
          inSec: typeof parsed.inSec === 'number' && Number.isFinite(parsed.inSec) ? parsed.inSec : undefined,
          outSec: typeof parsed.outSec === 'number' && Number.isFinite(parsed.outSec) ? parsed.outSec : undefined,
          useSlice: Boolean(parsed.useSlice),
        };
      }
    } catch {
      // fall through to simple MIME
    }
  }
  const simpleId = dt.getData(MEDIA_BIN_MIME);
  if (simpleId) return { itemId: simpleId };
  return null;
}

export function setMediaBinDragData(dt: DataTransfer, payload: MediaBinDragPayload): void {
  dt.setData(MEDIA_BIN_MIME, payload.itemId);
  dt.setData(MEDIA_BIN_PAYLOAD_MIME, JSON.stringify(payload));
  dt.effectAllowed = 'copy';
}

function drawThumbnailToDataUrl(
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  maxDim = 160
): string | undefined {
  if (srcW <= 0 || srcH <= 0) return undefined;
  const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
  const w = Math.max(1, Math.round(srcW * scale));
  const h = Math.max(1, Math.round(srcH * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;
  ctx.imageSmoothingEnabled = srcW > 64 || srcH > 64;
  ctx.drawImage(source, 0, 0, w, h);
  try {
    return canvas.toDataURL('image/webp', 0.82);
  } catch {
    return canvas.toDataURL('image/png');
  }
}

async function extractImageMeta(blob: Blob): Promise<ExtractedMediaMetadata> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(blob);
      const thumb = drawThumbnailToDataUrl(bmp, bmp.width, bmp.height, 160);
      const res = { width: bmp.width, height: bmp.height, thumbnailDataUrl: thumb };
      bmp.close();
      return res;
    } catch {
      // fallback below
    }
  }

  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const thumb = drawThumbnailToDataUrl(img, img.naturalWidth, img.naturalHeight, 160);
      URL.revokeObjectURL(url);
      resolve({ width: img.naturalWidth, height: img.naturalHeight, thumbnailDataUrl: thumb });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({});
    };
    img.src = url;
  });
}

async function extractVideoMeta(blob: Blob): Promise<ExtractedMediaMetadata> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const video = document.createElement('video');
    video.muted = true;
    video.preload = 'metadata';
    video.playsInline = true;

    let done = false;
    const finish = (meta: ExtractedMediaMetadata) => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      video.pause();
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
      resolve(meta);
    };

    const timer = window.setTimeout(() => finish({}), 3500);

    video.onloadedmetadata = () => {
      const durationSec = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : undefined;
      const width = video.videoWidth || undefined;
      const height = video.videoHeight || undefined;
      const seekTo = durationSec ? Math.min(0.25, durationSec * 0.1) : 0;
      const capture = () => {
        const thumb =
          video.videoWidth > 0 && video.videoHeight > 0
            ? drawThumbnailToDataUrl(video, video.videoWidth, video.videoHeight, 180)
            : undefined;
        finish({ width, height, durationSec, thumbnailDataUrl: thumb });
      };
      if (seekTo > 0.01) {
        video.onseeked = capture;
        try {
          video.currentTime = seekTo;
        } catch {
          capture();
        }
      } else {
        video.onloadeddata = capture;
      }
    };

    video.onerror = () => finish({});
    video.src = url;
  });
}

async function extractAudioMeta(blob: Blob): Promise<ExtractedMediaMetadata> {
  // Skip full in-RAM PCM decode for huge files (>40 MB) — read duration via <audio> element instead
  if (blob.size > 40 * 1024 * 1024) {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(blob);
      const audio = document.createElement('audio');
      audio.preload = 'metadata';
      const timer = window.setTimeout(() => {
        URL.revokeObjectURL(url);
        resolve({});
      }, 3000);
      audio.onloadedmetadata = () => {
        window.clearTimeout(timer);
        const durationSec = Number.isFinite(audio.duration) ? audio.duration : undefined;
        URL.revokeObjectURL(url);
        resolve({ durationSec });
      };
      audio.onerror = () => {
        window.clearTimeout(timer);
        URL.revokeObjectURL(url);
        resolve({});
      };
      audio.src = url;
    });
  }

  let ctx: AudioContext | null = null;
  try {
    const buf = await blob.arrayBuffer();
    ctx = new AudioContext();
    const decoded = await ctx.decodeAudioData(buf.slice(0));
    const peaks = computeWaveformPeaks(decoded.getChannelData(0), 64);
    return { durationSec: decoded.duration, waveformPeaks: peaks };
  } catch {
    return {};
  } finally {
    if (ctx) void ctx.close().catch(() => undefined);
  }
}

export async function extractMediaMetadata(
  blob: Blob,
  _fileName: string,
  kind: MediaBinKind
): Promise<ExtractedMediaMetadata> {
  if (kind === 'image') return extractImageMeta(blob);
  if (kind === 'video') return extractVideoMeta(blob);
  return extractAudioMeta(blob);
}

export function stripFileExtension(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}
