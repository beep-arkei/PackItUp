/**
 * Pure Ogg Vorbis container/codec inspector and `sounds.json` reference helpers.
 * Zero React/DOM dependencies — safely testable in Node/Vitest.
 */

export type DetectedAudioCodec =
  | 'vorbis'
  | 'opus'
  | 'flac'
  | 'wav'
  | 'mp3'
  | 'mp4'
  | 'webm-mkv'
  | 'unknown';

export interface OggInspectionResult {
  valid: boolean;
  codec: DetectedAudioCodec;
  label: string;
}

function matchAscii(bytes: Uint8Array, offset: number, text: string): boolean {
  if (offset + text.length > bytes.length) return false;
  for (let i = 0; i < text.length; i++) {
    if (bytes[offset + i] !== text.charCodeAt(i)) return false;
  }
  return true;
}

/**
 * Inspects raw bytes of an `.ogg` file to verify whether it is genuine Ogg Vorbis
 * (the only codec Minecraft: Java Edition's OpenAL sound engine reliably loads).
 */
export function inspectOggBuffer(buf: ArrayBuffer | Uint8Array): OggInspectionResult {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (bytes.length < 4) {
    return { valid: false, codec: 'unknown', label: 'Empty or truncated file' };
  }

  // Ogg container check: "OggS"
  if (matchAscii(bytes, 0, 'OggS')) {
    if (bytes.length < 28) {
      return { valid: false, codec: 'unknown', label: 'Truncated Ogg header' };
    }
    const segCount = bytes[26];
    const payloadOffset = 27 + segCount;
    if (payloadOffset + 5 <= bytes.length) {
      // Vorbis identification header: 0x01 + "vorbis"
      if (
        payloadOffset + 7 <= bytes.length &&
        bytes[payloadOffset] === 0x01 &&
        matchAscii(bytes, payloadOffset + 1, 'vorbis')
      ) {
        return { valid: true, codec: 'vorbis', label: 'Valid Ogg Vorbis' };
      }
      // Opus header: "OpusHead"
      if (payloadOffset + 8 <= bytes.length && matchAscii(bytes, payloadOffset, 'OpusHead')) {
        return { valid: false, codec: 'opus', label: 'Ogg Opus (Minecraft requires Ogg Vorbis)' };
      }
      // Ogg FLAC header: 0x7F + "FLAC"
      if (bytes[payloadOffset] === 0x7f && matchAscii(bytes, payloadOffset + 1, 'FLAC')) {
        return { valid: false, codec: 'flac', label: 'Ogg FLAC (Minecraft requires Ogg Vorbis)' };
      }
    }
    return { valid: false, codec: 'unknown', label: 'Unknown Ogg stream (not Vorbis)' };
  }

  // RIFF WAVE
  if (matchAscii(bytes, 0, 'RIFF') && matchAscii(bytes, 8, 'WAVE')) {
    return { valid: false, codec: 'wav', label: 'WAV audio renamed to .ogg (needs Ogg Vorbis conversion)' };
  }
  // Native FLAC
  if (matchAscii(bytes, 0, 'fLaC')) {
    return { valid: false, codec: 'flac', label: 'FLAC audio renamed to .ogg (needs Ogg Vorbis conversion)' };
  }
  // MP3 (ID3 tag or MPEG frame sync)
  if (matchAscii(bytes, 0, 'ID3') || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)) {
    return { valid: false, codec: 'mp3', label: 'MP3 audio renamed to .ogg (needs Ogg Vorbis conversion)' };
  }
  // MP4 / M4A / MOV
  if (matchAscii(bytes, 4, 'ftyp')) {
    return { valid: false, codec: 'mp4', label: 'MP4/M4A container renamed to .ogg (needs Ogg Vorbis conversion)' };
  }
  // WebM / MKV (EBML header)
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    return { valid: false, codec: 'webm-mkv', label: 'WebM/MKV container renamed to .ogg (needs Ogg Vorbis conversion)' };
  }

  return { valid: false, codec: 'unknown', label: 'Unrecognized audio format (not valid Ogg Vorbis)' };
}

/**
 * Normalizes `assets/minecraft/sounds/mob/creeper/hurt1.ogg` -> `mob/creeper/hurt1`.
 */
export function assetPathToSoundId(assetPath: string): string {
  return assetPath
    .replace(/\\/g, '/')
    .replace(/^assets\/[^/]+\/sounds\//i, '')
    .replace(/\.ogg$/i, '')
    .toLowerCase();
}

/**
 * Returns true if the given sound asset path is referenced by any event in `sounds.json`.
 */
export function isSoundReferencedInSoundsJson(
  assetPath: string,
  soundsJsonRaw: string | null
): boolean {
  if (!soundsJsonRaw) return false;
  const targetId = assetPathToSoundId(assetPath);
  try {
    const parsed = JSON.parse(soundsJsonRaw) as Record<
      string,
      { sounds?: (string | { name?: string })[] }
    >;
    for (const def of Object.values(parsed)) {
      if (!def || !Array.isArray(def.sounds)) continue;
      for (const entry of def.sounds) {
        const rawName = typeof entry === 'string' ? entry : entry?.name;
        if (!rawName || typeof rawName !== 'string') continue;
        const clean = rawName.replace(/^minecraft:/i, '').replace(/\.ogg$/i, '').toLowerCase();
        if (clean === targetId) return true;
      }
    }
  } catch {
    return false;
  }
  return false;
}

/**
 * Suggests an isolated, mob/event-scoped sound ID when forking/copying an existing sound.
 * e.g., `entity.creeper.hurt` + `mob/zombie/say1` -> `mob/creeper/say1_custom`.
 */
export function suggestForkSoundId(eventName: string, sourceSoundId: string): string {
  const cleanSrc = sourceSoundId
    .replace(/^minecraft:/i, '')
    .replace(/^assets\/minecraft\/sounds\//i, '')
    .replace(/\.ogg$/i, '')
    .replace(/[^a-z0-9/_-]+/gi, '_')
    .toLowerCase();
  const srcBase = (cleanSrc.split('/').pop() || 'sound').replace(/[^a-z0-9_-]+/g, '_');

  const evParts = eventName
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '_')
    .split('.')
    .filter(Boolean);

  let folder = 'custom';
  if (evParts[0] === 'entity' && evParts[1]) {
    folder = `mob/${evParts[1]}`;
  } else if (evParts[0] === 'block' && evParts[1]) {
    folder = `block/${evParts[1]}`;
  } else if (evParts[0] === 'weather' && evParts[1]) {
    folder = `ambient/weather`;
  } else if (evParts[0]) {
    folder = `custom/${evParts[0]}`;
  }

  return `${folder}/${srcBase}_custom`;
}
