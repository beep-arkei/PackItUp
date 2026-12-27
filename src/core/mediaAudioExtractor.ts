/**
 * Two-tier instant Audio & Video-to-Audio decoder:
 * - Tier 1: Native Web Audio `AudioContext.decodeAudioData()` (fast, zero-latency for .mp4/.webm/.wav/.mp3/.ogg)
 * - Tier 2: Electron FFmpeg IPC fallback (`-vn -acodec pcm_s16le -f wav`) for .mkv / unsupported .mov codecs
 *
 * Strictly reports missing audio tracks honestly — never fabricates audio.
 */

import { getDesktopBridge } from './desktopBridge';
import { VIDEO_DROP_EXTS, getFileExtLower } from './dropMatcher';

export const SUPPORTED_AUDIO_VIDEO_ACCEPT =
  '.ogg,.wav,.mp3,.flac,.m4a,.mp4,.webm,.mov,.m4v,.mkv,audio/*,video/*';

export function isVideoFileName(fileName: string): boolean {
  return VIDEO_DROP_EXTS.includes(getFileExtLower(fileName));
}

export async function decodeMediaToAudioBuffer(
  bytes: ArrayBuffer,
  fileName: string,
  audioCtx?: AudioContext
): Promise<AudioBuffer> {
  const ownedCtx = !audioCtx;
  const ctx = audioCtx ?? new AudioContext();
  const isVideo = isVideoFileName(fileName);

  try {
    // Tier 1: Instant native Web Audio decode
    try {
      const decoded = await ctx.decodeAudioData(bytes.slice(0));
      if (decoded.numberOfChannels === 0 || decoded.length === 0) {
        throw new Error(`No audio track found in ${fileName}.`);
      }
      return decoded;
    } catch (nativeErr) {
      const bridge = getDesktopBridge();
      // Tier 2: Electron FFmpeg demux fallback (if available)
      if (bridge?.extractAudioWithFfmpeg) {
        const res = await bridge.extractAudioWithFfmpeg(fileName, new Uint8Array(bytes));
        if ('error' in res) {
          throw new Error(res.error);
        }
        const wavBuf = res.wavBytes.buffer.slice(
          res.wavBytes.byteOffset,
          res.wavBytes.byteOffset + res.wavBytes.byteLength
        ) as ArrayBuffer;
        const decoded = await ctx.decodeAudioData(wavBuf);
        if (decoded.numberOfChannels === 0 || decoded.length === 0) {
          throw new Error(`No audio track found in ${fileName}.`);
        }
        return decoded;
      }

      if (isVideo) {
        const ext = getFileExtLower(fileName);
        throw new Error(
          ext === '.mkv' || ext === '.mov'
            ? `Could not decode ${fileName} in the browser (install FFmpeg with the desktop app or convert to .mp4/.webm/.ogg).`
            : `No audio track found in ${fileName} (or unsupported video codec).`
        );
      }
      throw nativeErr instanceof Error ? nativeErr : new Error(`Failed to decode audio from ${fileName}.`);
    }
  } finally {
    if (ownedCtx) {
      void ctx.close().catch(() => undefined);
    }
  }
}
