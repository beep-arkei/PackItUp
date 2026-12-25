import React, { useEffect, useRef, useState } from 'react';
import { useProject } from '../../state/ProjectContext';
import type { AssetEntry } from '../../core/types';
import { PixelIcon } from '../ui/PixelIcon';

// Lightweight URL cache to avoid repeatedly allocating Blob URLs per row
const blobUrlCache = new Map<string, string>();

export const AssetPreviewChip: React.FC<{ asset: AssetEntry; size?: number }> = ({
  asset,
  size = 16,
}) => {
  const { readAssetData, activeProject } = useProject();
  const [thumbUrl, setThumbUrl] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const cacheKey = `${activeProject?.id ?? 'none'}::${asset.path}::${asset.edited ? asset.sizeBytes : 'v'}`;

  useEffect(() => {
    if (asset.tags.mediaType !== 'texture') {
      setThumbUrl(null);
      return;
    }
    const existing = blobUrlCache.get(cacheKey);
    if (existing) {
      setThumbUrl(existing);
      return;
    }

    let cancelled = false;
    void readAssetData(asset.path).then((bin) => {
      if (cancelled || !bin) return;
      const url = URL.createObjectURL(new Blob([bin.data], { type: bin.mimeType || 'image/png' }));
      blobUrlCache.set(cacheKey, url);
      setThumbUrl(url);
    });

    return () => {
      cancelled = true;
    };
  }, [asset.path, asset.tags.mediaType, asset.edited, cacheKey, readAssetData]);

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
      audioRef.current = null;
    };
  }, []);

  if (asset.tags.mediaType === 'texture') {
    if (!thumbUrl) {
      return (
        <span
          className="inline-flex items-center justify-center shrink-0 bg-[var(--bg-canvas)] border border-[var(--border)] text-[var(--text-muted)]"
          style={{ width: size, height: size }}
        >
          <PixelIcon name="image" size={16} className={size <= 18 ? 'scale-75' : ''} />
        </span>
      );
    }
    return (
      <img
        src={thumbUrl}
        alt=""
        loading="lazy"
        className="shrink-0 pixelated checkerboard border border-[var(--border)] object-contain"
        style={{ width: size, height: size }}
      />
    );
  }

  if (asset.tags.mediaType === 'audio') {
    const togglePlay = async (e: React.MouseEvent) => {
      e.stopPropagation();
      if (playing && audioRef.current) {
        audioRef.current.pause();
        setPlaying(false);
        return;
      }
      const bin = await readAssetData(asset.path);
      if (!bin) return;
      audioRef.current?.pause();
      const url = URL.createObjectURL(new Blob([bin.data.slice()], { type: bin.mimeType || 'audio/ogg' }));
      const audio = new Audio(url);
      audioRef.current = audio;
      audio.onended = () => {
        setPlaying(false);
        URL.revokeObjectURL(url);
      };
      audio.onerror = () => {
        setPlaying(false);
        URL.revokeObjectURL(url);
      };
      setPlaying(true);
      await audio.play().catch(() => setPlaying(false));
    };

    return (
      <button
        type="button"
        title={playing ? 'Pause preview' : 'Play preview'}
        onClick={togglePlay}
        className="inline-flex items-center justify-center shrink-0 w-4 h-4 rounded-[2px] bg-[var(--bg-elevated)] border border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--accent)] hover:border-[var(--accent)] cursor-pointer"
      >
        <PixelIcon name={playing ? 'pause' : 'play'} size={16} className="scale-75" />
      </button>
    );
  }

  if (asset.tags.mediaType === 'model') {
    return (
      <span className="inline-flex items-center justify-center shrink-0 px-1 h-4 font-mono-tech text-[9px] font-semibold bg-[var(--bg-elevated)] border border-[var(--border)] text-[var(--accent)]">
        3D
      </span>
    );
  }

  if (asset.tags.mediaType === 'mcmeta') {
    return <PixelIcon name="film" size={16} className="text-[var(--text-muted)] scale-90" />;
  }

  if (asset.tags.mediaType === 'blockstate') {
    return <PixelIcon name="cube" size={16} className="text-[var(--text-muted)] scale-90" />;
  }

  return <PixelIcon name="text" size={16} className="text-[var(--text-muted)] scale-90" />;
};
