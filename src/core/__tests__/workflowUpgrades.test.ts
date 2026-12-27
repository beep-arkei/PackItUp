import { describe, expect, it } from 'vitest';
import {
  assetPathToSoundId,
  inspectOggBuffer,
  isSoundReferencedInSoundsJson,
  suggestForkSoundId,
} from '../oggInspector';
import { classifyDroppedExtension, matchDroppedFileToFolder } from '../dropMatcher';
import { isVideoFileName } from '../mediaAudioExtractor';

function buildOggPageHeader(payload: Uint8Array): Uint8Array {
  const buf = new Uint8Array(28 + payload.length);
  buf.set([0x4f, 0x67, 0x67, 0x53], 0); // "OggS"
  buf[26] = 1; // 1 segment
  buf[27] = payload.length;
  buf.set(payload, 28);
  return buf;
}

describe('workflow upgrades core', () => {
  it('inspects Ogg Vorbis vs Opus, WAV, MP3, MP4, WebM/MKV containers accurately', () => {
    const vorbis = buildOggPageHeader(new Uint8Array([0x01, 0x76, 0x6f, 0x72, 0x62, 0x69, 0x73]));
    expect(inspectOggBuffer(vorbis)).toMatchObject({ valid: true, codec: 'vorbis' });

    const opus = buildOggPageHeader(new TextEncoder().encode('OpusHead'));
    expect(inspectOggBuffer(opus)).toMatchObject({ valid: false, codec: 'opus' });

    const oggFlac = buildOggPageHeader(new Uint8Array([0x7f, 0x46, 0x4c, 0x41, 0x43]));
    expect(inspectOggBuffer(oggFlac)).toMatchObject({ valid: false, codec: 'flac' });

    const wav = new Uint8Array(12);
    wav.set(new TextEncoder().encode('RIFF'), 0);
    wav.set(new TextEncoder().encode('WAVE'), 8);
    expect(inspectOggBuffer(wav)).toMatchObject({ valid: false, codec: 'wav' });

    const mp3 = new Uint8Array([0x49, 0x44, 0x33, 0x04, 0x00, 0x00]);
    expect(inspectOggBuffer(mp3)).toMatchObject({ valid: false, codec: 'mp3' });

    const mp4 = new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70]);
    expect(inspectOggBuffer(mp4)).toMatchObject({ valid: false, codec: 'mp4' });

    const mkv = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x9f]);
    expect(inspectOggBuffer(mkv)).toMatchObject({ valid: false, codec: 'webm-mkv' });

    expect(inspectOggBuffer(new Uint8Array([1, 2])).valid).toBe(false);
  });

  it('normalizes sound IDs, detects sounds.json references, and suggests isolated fork paths', () => {
    expect(assetPathToSoundId('assets/minecraft/sounds/mob/creeper/hurt1.ogg')).toBe(
      'mob/creeper/hurt1'
    );

    const soundsJson = JSON.stringify({
      'entity.creeper.hurt': {
        sounds: ['mob/creeper/hurt1', { name: 'minecraft:mob/zombie/say1', volume: 0.8 }],
      },
    });
    expect(isSoundReferencedInSoundsJson('assets/minecraft/sounds/mob/creeper/hurt1.ogg', soundsJson)).toBe(true);
    expect(isSoundReferencedInSoundsJson('assets/minecraft/sounds/mob/zombie/say1.ogg', soundsJson)).toBe(true);
    expect(isSoundReferencedInSoundsJson('assets/minecraft/sounds/custom/new_sound.ogg', soundsJson)).toBe(false);

    expect(suggestForkSoundId('entity.creeper.hurt', 'mob/zombie/say1')).toBe(
      'mob/creeper/say1_custom'
    );
    expect(suggestForkSoundId('weather.rain', 'ambient/cave/cave1')).toBe(
      'ambient/weather/cave1_custom'
    );
  });

  it('matches exact and smart convertible filenames inside dropped folders', () => {
    expect(classifyDroppedExtension('clip.mp4')).toBe('video');
    expect(classifyDroppedExtension('photo.WEBP')).toBe('image');
    expect(classifyDroppedExtension('song.mp3')).toBe('audio');
    expect(isVideoFileName('movie.mkv')).toBe(true);
    expect(isVideoFileName('voice.ogg')).toBe(false);

    const weatherAssets = [
      'assets/minecraft/sounds/ambient/weather/rain1.ogg',
      'assets/minecraft/sounds/ambient/weather/thunder1.ogg',
    ];
    expect(
      matchDroppedFileToFolder('rain1.ogg', 'assets/minecraft/sounds/ambient/weather', weatherAssets)
    ).toMatchObject({ matchedPath: 'assets/minecraft/sounds/ambient/weather/rain1.ogg', conversion: 'none' });

    expect(
      matchDroppedFileToFolder('rain1.mp3', 'assets/minecraft/sounds/ambient/weather', weatherAssets)
    ).toMatchObject({ matchedPath: 'assets/minecraft/sounds/ambient/weather/rain1.ogg', conversion: 'audio-to-ogg' });

    expect(
      matchDroppedFileToFolder('rain1.mp4', 'assets/minecraft/sounds/ambient/weather', weatherAssets)
    ).toMatchObject({ matchedPath: 'assets/minecraft/sounds/ambient/weather/rain1.ogg', conversion: 'video-to-ogg' });

    expect(
      matchDroppedFileToFolder('boom.wav', 'assets/minecraft/sounds/ambient/weather', weatherAssets)
    ).toMatchObject({ matchedPath: null, conversion: 'audio-to-ogg', suggestedNewName: 'boom.ogg' });

    const blockAssets = ['assets/minecraft/textures/block/oak_planks.png'];
    expect(
      matchDroppedFileToFolder('oak_planks.jpg', 'assets/minecraft/textures/block', blockAssets)
    ).toMatchObject({ matchedPath: 'assets/minecraft/textures/block/oak_planks.png', conversion: 'image-to-png' });
  });
});
