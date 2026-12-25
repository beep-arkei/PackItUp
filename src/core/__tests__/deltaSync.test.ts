import { describe, expect, it } from 'vitest';
import { computeDeltaSyncPlan, hashContent } from '../deltaSync';

describe('deltaSync engine', () => {
  it('produces deterministic hashes for strings and binary buffers', () => {
    const h1 = hashContent('pack_format:46');
    const h2 = hashContent('pack_format:46');
    const h3 = hashContent('pack_format:64');
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);

    const bytes = new TextEncoder().encode('pack_format:46');
    expect(hashContent(bytes)).toBe(h1);
  });

  it('writes all files on initial push, skips unchanged files, and deletes reset files', () => {
    const files1 = new Map<string, ArrayBuffer | string>([
      ['pack.mcmeta', '{"pack":{"pack_format":46}}'],
      ['assets/minecraft/textures/block/stone.png', new Uint8Array([1, 2, 3, 4]).buffer],
      ['assets/minecraft/textures/block/dirt.png', new Uint8Array([5, 6, 7, 8]).buffer],
    ]);

    // Initial push
    const p1 = computeDeltaSyncPlan(files1, {});
    expect(p1.toWrite.length).toBe(3);
    expect(p1.toDelete.length).toBe(0);
    expect(p1.unchangedCount).toBe(0);

    // No-op push
    const p2 = computeDeltaSyncPlan(files1, p1.nextSnapshot);
    expect(p2.toWrite.length).toBe(0);
    expect(p2.toDelete.length).toBe(0);
    expect(p2.unchangedCount).toBe(3);

    // Modify stone.png and remove dirt.png (reset to vanilla)
    const files2 = new Map<string, ArrayBuffer | string>([
      ['pack.mcmeta', '{"pack":{"pack_format":46}}'],
      ['assets/minecraft/textures/block/stone.png', new Uint8Array([9, 9, 9, 9]).buffer],
    ]);
    const p3 = computeDeltaSyncPlan(files2, p1.nextSnapshot);
    expect(p3.toWrite.map((f) => f.relativePath)).toEqual([
      'assets/minecraft/textures/block/stone.png',
    ]);
    expect(p3.toDelete).toEqual(['assets/minecraft/textures/block/dirt.png']);
    expect(p3.unchangedCount).toBe(1);

    // Force full re-sync
    const p4 = computeDeltaSyncPlan(files2, p3.nextSnapshot, true);
    expect(p4.toWrite.length).toBe(2);
    expect(p4.unchangedCount).toBe(0);
  });
});
