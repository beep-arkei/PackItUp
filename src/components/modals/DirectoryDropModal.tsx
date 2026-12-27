import React, { useMemo, useState } from 'react';
import { useProject } from '../../state/ProjectContext';
import {
  classifyDroppedExtension,
  matchDroppedFileToFolder,
  type DroppedConversionKind,
} from '../../core/dropMatcher';
import { decodeMediaToAudioBuffer } from '../../core/mediaAudioExtractor';
import { renderMultiTrackAndEncodeOgg } from '../editors/audio/oggEncoder';
import { createDefaultFxRack, shouldDefaultMonoForPath } from '../editors/audio/studioTypes';
import { encodePngRgba } from '../../core/pngCodec';
import { mimeFromPath } from '../../core/jarLoader';
import { ToolButton } from '../ui/ToolButton';
import { ToggleSwitch } from '../ui/ToggleSwitch';
import { PixelIcon } from '../ui/PixelIcon';

interface DirectoryDropModalProps {
  folderPath: string;
  files: File[];
  folderAssets: string[];
  onClose: () => void;
}

interface DropItemState {
  file: File;
  matchedPath: string | null;
  conversion: DroppedConversionKind;
  suggestedNewName: string;
  decision: 'replace' | 'map' | 'add' | 'skip';
  mapTargetPath: string;
  newFileName: string;
  linkSoundsJson: boolean;
  soundsEventName: string;
}

async function convertFileForTarget(
  file: File,
  targetPath: string
): Promise<{ data: ArrayBuffer; mimeType: string }> {
  const targetLower = targetPath.toLowerCase();
  const srcKind = classifyDroppedExtension(file.name);
  const raw = await file.arrayBuffer();

  if (targetLower.endsWith('.ogg') && (srcKind === 'audio' || srcKind === 'video') && !file.name.toLowerCase().endsWith('.ogg')) {
    const decoded = await decodeMediaToAudioBuffer(raw, file.name);
    const ogg = await renderMultiTrackAndEncodeOgg(
      [
        {
          id: 'd-t1',
          name: file.name,
          muted: false,
          solo: false,
          volume: 100,
          pan: 0,
          clips: [
            {
              id: 'd-c1',
              name: file.name,
              buffer: decoded,
              startSec: 0,
              trimStartSec: 0,
              trimDurationSec: decoded.duration,
              fadeInSec: 0,
              fadeOutSec: 0,
              speed: 1,
              pitchSemitones: 0,
              pitchCents: 0,
              linkPitchSpeed: false,
              gainPercent: 100,
              reversed: false,
            },
          ],
        },
      ],
      {
        fxRack: createDefaultFxRack(),
        masterVolumePercent: 100,
        outputChannels: shouldDefaultMonoForPath(targetPath) ? 1 : 2,
        normalizePeak: false,
        autoCrossfade: false,
      }
    );
    return { data: ogg, mimeType: 'audio/ogg' };
  }

  if (targetLower.endsWith('.png') && srcKind === 'image' && !file.name.toLowerCase().endsWith('.png')) {
    const bmp = await createImageBitmap(new Blob([raw], { type: file.type || 'image/png' }));
    const c = document.createElement('canvas');
    c.width = bmp.width;
    c.height = bmp.height;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(bmp, 0, 0);
    bmp.close();
    const img = ctx.getImageData(0, 0, c.width, c.height);
    return { data: await encodePngRgba(c.width, c.height, img.data), mimeType: 'image/png' };
  }

  return { data: raw, mimeType: mimeFromPath(targetPath) };
}

export const DirectoryDropModal: React.FC<DirectoryDropModalProps> = ({
  folderPath,
  files,
  folderAssets,
  onClose,
}) => {
  const { applyBatchEdits, linkSoundInSoundsJson, pushToast } = useProject();
  const cleanFolder = folderPath.replace(/\\/g, '/').replace(/\/+$/, '');

  const [items, setItems] = useState<DropItemState[]>(() =>
    files.map((file) => {
      const m = matchDroppedFileToFolder(file.name, cleanFolder, folderAssets);
      const isOgg = m.suggestedNewName.toLowerCase().endsWith('.ogg');
      return {
        file,
        matchedPath: m.matchedPath,
        conversion: m.conversion,
        suggestedNewName: m.suggestedNewName,
        decision: m.matchedPath ? 'replace' : 'add',
        mapTargetPath: m.matchedPath ?? folderAssets[0] ?? '',
        newFileName: m.suggestedNewName,
        linkSoundsJson: isOgg && cleanFolder.includes('/sounds'),
        soundsEventName: isOgg ? `custom.${m.suggestedNewName.replace(/\.ogg$/i, '')}` : '',
      };
    })
  );
  const [mapFilter, setMapFilter] = useState('');
  const [busy, setBusy] = useState(false);

  const filteredFolderAssets = useMemo(() => {
    const q = mapFilter.trim().toLowerCase();
    const list = q ? folderAssets.filter((p) => p.toLowerCase().includes(q)) : folderAssets;
    return list.slice(0, 120);
  }, [folderAssets, mapFilter]);

  const matchedCount = items.filter((it) => Boolean(it.matchedPath)).length;

  const setAllMatched = (decision: 'replace' | 'skip') => {
    setItems((prev) => prev.map((it) => (it.matchedPath ? { ...it, decision } : it)));
  };

  const handleApply = async () => {
    setBusy(true);
    try {
      const updates: { path: string; data: ArrayBuffer; mimeType: string; markStatus: 'wip' }[] = [];
      const toLink: { path: string; eventName: string }[] = [];

      for (const it of items) {
        if (it.decision === 'skip') continue;
        let targetPath = '';
        if (it.decision === 'replace' && it.matchedPath) {
          targetPath = it.matchedPath;
        } else if (it.decision === 'map' && it.mapTargetPath) {
          targetPath = it.mapTargetPath;
        } else {
          const cleanName = it.newFileName.trim().replace(/^[/\\]+/, '') || it.suggestedNewName;
          targetPath = cleanFolder ? `${cleanFolder}/${cleanName}` : cleanName;
        }
        const converted = await convertFileForTarget(it.file, targetPath);
        updates.push({
          path: targetPath,
          data: converted.data,
          mimeType: converted.mimeType,
          markStatus: 'wip',
        });
        if (it.decision === 'add' && targetPath.toLowerCase().endsWith('.ogg') && it.linkSoundsJson && it.soundsEventName.trim()) {
          toLink.push({ path: targetPath, eventName: it.soundsEventName.trim() });
        }
      }

      if (updates.length > 0) {
        await applyBatchEdits(updates, [], `Drop Import ${updates.length} File(s)`);
        for (const l of toLink) {
          await linkSoundInSoundsJson(l.path, l.eventName);
        }
        pushToast(`Imported ${updates.length} file(s) into ${cleanFolder || 'pack'}.`, 'success');
      }
      onClose();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to import dropped file(s).', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-[680px] max-w-full max-h-[86vh] bg-[var(--bg-panel)] border border-[var(--border-strong)] rounded-[2px] flex flex-col overflow-hidden">
        <div className="h-10 px-4 shrink-0 flex items-center justify-between bg-[var(--bg-app)] border-b border-[var(--border)]">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="text-xs font-semibold text-[var(--text-primary)]">Smart Folder Drop</h2>
            <span className="font-mono-tech text-[10px] text-[var(--accent)] truncate">
              {cleanFolder || 'assets'}
            </span>
          </div>
          <ToolButton variant="ghost" size="xs" onClick={onClose} disabled={busy}>
            <PixelIcon name="close" size={16} />
          </ToolButton>
        </div>

        {matchedCount >= 2 && (
          <div className="px-3 py-1.5 shrink-0 flex items-center justify-between bg-[var(--bg-elevated)] border-b border-[var(--border)] text-[10px]">
            <span className="text-[var(--text-secondary)]">
              {matchedCount} file(s) matched existing assets in this folder.
            </span>
            <div className="flex items-center gap-1">
              <ToolButton size="xs" onClick={() => setAllMatched('replace')}>
                Replace All Matched
              </ToolButton>
              <ToolButton size="xs" onClick={() => setAllMatched('skip')}>
                Skip All Matched
              </ToolButton>
            </div>
          </div>
        )}

        <div className="flex-1 min-h-[180px] overflow-y-auto p-3 flex flex-col gap-2.5 bg-[var(--bg-canvas)]">
          {items.map((it, idx) => (
            <div
              key={`${it.file.name}-${idx}`}
              className="p-2.5 bg-[var(--bg-panel)] border border-[var(--border)] flex flex-col gap-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="font-mono-tech text-[11px] text-[var(--text-primary)] truncate">
                    {it.file.name}
                    {it.conversion !== 'none' && (
                      <span className="ml-1.5 px-1 py-0.5 text-[9px] bg-[var(--accent-muted)] text-[var(--accent)] border border-[var(--accent)]/40">
                        {it.conversion === 'video-to-ogg'
                          ? 'VIDEO → OGG'
                          : it.conversion === 'audio-to-ogg'
                            ? 'AUDIO → OGG'
                            : 'IMG → PNG'}
                      </span>
                    )}
                  </div>
                  <div className="font-mono-tech text-[10px] text-[var(--text-muted)] truncate">
                    {it.matchedPath
                      ? `Matches: ${it.matchedPath.split('/').pop()}`
                      : 'No matching filename in this folder'}
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  {it.matchedPath ? (
                    <>
                      <ToolButton
                        size="xs"
                        active={it.decision === 'replace'}
                        onClick={() =>
                          setItems((prev) => prev.map((r, i) => (i === idx ? { ...r, decision: 'replace' } : r)))
                        }
                      >
                        Replace
                      </ToolButton>
                      <ToolButton
                        size="xs"
                        active={it.decision === 'skip'}
                        onClick={() =>
                          setItems((prev) => prev.map((r, i) => (i === idx ? { ...r, decision: 'skip' } : r)))
                        }
                      >
                        Skip
                      </ToolButton>
                    </>
                  ) : (
                    <>
                      <ToolButton
                        size="xs"
                        active={it.decision === 'map'}
                        disabled={folderAssets.length === 0}
                        onClick={() =>
                          setItems((prev) => prev.map((r, i) => (i === idx ? { ...r, decision: 'map' } : r)))
                        }
                      >
                        Map &amp; Replace
                      </ToolButton>
                      <ToolButton
                        size="xs"
                        active={it.decision === 'add'}
                        onClick={() =>
                          setItems((prev) => prev.map((r, i) => (i === idx ? { ...r, decision: 'add' } : r)))
                        }
                      >
                        Add New
                      </ToolButton>
                      <ToolButton
                        size="xs"
                        active={it.decision === 'skip'}
                        onClick={() =>
                          setItems((prev) => prev.map((r, i) => (i === idx ? { ...r, decision: 'skip' } : r)))
                        }
                      >
                        Skip
                      </ToolButton>
                    </>
                  )}
                </div>
              </div>

              {it.decision === 'map' && (
                <div className="flex flex-col gap-1 pt-1.5 border-t border-[var(--border)]">
                  <input
                    type="text"
                    value={mapFilter}
                    onChange={(e) => setMapFilter(e.target.value)}
                    placeholder="Filter existing files in folder..."
                    className="h-6 px-2 text-[10px] bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px]"
                  />
                  <select
                    value={it.mapTargetPath}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, mapTargetPath: e.target.value } : r))
                      )
                    }
                    className="h-7 px-2 font-mono-tech text-[10px] bg-[var(--bg-elevated)] border border-[var(--border)] rounded-[2px]"
                  >
                    {filteredFolderAssets.map((p) => (
                      <option key={p} value={p}>
                        {p.split('/').pop()}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {it.decision === 'add' && (
                <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-[var(--border)]">
                  <input
                    type="text"
                    value={it.newFileName}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, newFileName: e.target.value } : r))
                      )
                    }
                    className="h-6 px-2 font-mono-tech text-[10px] bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px] flex-1 min-w-[140px]"
                  />
                  {it.newFileName.toLowerCase().endsWith('.ogg') && (
                    <>
                      <ToggleSwitch
                        checked={it.linkSoundsJson}
                        onChange={(v) =>
                          setItems((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, linkSoundsJson: v } : r))
                          )
                        }
                        label="Link in sounds.json"
                      />
                      {it.linkSoundsJson && (
                        <input
                          type="text"
                          value={it.soundsEventName}
                          onChange={(e) =>
                            setItems((prev) =>
                              prev.map((r, i) => (i === idx ? { ...r, soundsEventName: e.target.value } : r))
                            )
                          }
                          placeholder="event.name"
                          className="h-6 px-2 font-mono-tech text-[10px] bg-[var(--bg-canvas)] border border-[var(--border)] rounded-[2px] w-40"
                        />
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="h-12 px-4 shrink-0 flex items-center justify-end gap-1.5 bg-[var(--bg-app)] border-t border-[var(--border)]">
          <ToolButton size="sm" variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </ToolButton>
          <ToolButton size="sm" variant="primary" disabled={busy} onClick={() => void handleApply()}>
            <PixelIcon name="upload" size={16} />
            {busy ? 'Importing...' : 'Apply Drop Actions'}
          </ToolButton>
        </div>
      </div>
    </div>
  );
};
