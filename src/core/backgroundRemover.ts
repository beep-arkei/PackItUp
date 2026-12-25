export interface AutoBgRemoveOptions {
  /** Perceptual color distance tolerance (0..150). */
  tolerance: number;
  /** Also remove enclosed interior pockets matching the dominant border color. */
  includeInterior: boolean;
  /** Edge defringe passes (0..2) to clear anti-aliased cutout halos. */
  defringe: number;
}

export interface PointBgRemoveOptions {
  /** Perceptual color distance tolerance (0..150). */
  tolerance: number;
  /** When true, clears only connected matching pixels; when false, clears globally. */
  contiguous: boolean;
  /** Edge defringe passes (0..2) to clear anti-aliased cutout halos. */
  defringe: number;
}

/**
 * Redmean-weighted perceptual RGB distance normalized to roughly `0..255`.
 */
export function perceptualColorDistance(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number
): number {
  const rMean = (r1 + r2) * 0.5;
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  const weightedSq =
    (2 + rMean / 256) * dr * dr +
    4 * dg * dg +
    (2 + (255 - rMean) / 256) * db * db;
  // Max weightedSq at (0,0,0) vs (255,255,255) is 9 * 255^2
  return Math.sqrt(weightedSq) / 3;
}

/**
 * Detects the dominant background color along the 4 outer borders of an RGBA image.
 * Clusters border pixels within perceptual distance 18 and returns the weighted mean
 * RGB of the largest cluster (so a subject touching one edge doesn't skew detection).
 */
export function detectDominantBorderColor(
  data: Uint8ClampedArray,
  width: number,
  height: number
): [number, number, number] | null {
  if (width <= 0 || height <= 0 || data.length < width * height * 4) return null;

  interface Cluster {
    rSum: number;
    gSum: number;
    bSum: number;
    count: number;
  }

  const clusters: Cluster[] = [];
  const step = Math.max(1, Math.floor(Math.max(width, height) / 128));

  const samplePixel = (x: number, y: number) => {
    const idx = (y * width + x) * 4;
    if (data[idx + 3] < 16) return;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];

    let best: Cluster | null = null;
    let bestDist = 18;
    for (let i = 0; i < clusters.length; i++) {
      const c = clusters[i];
      const d = perceptualColorDistance(r, g, b, c.rSum / c.count, c.gSum / c.count, c.bSum / c.count);
      if (d <= bestDist) {
        bestDist = d;
        best = c;
      }
    }
    if (best) {
      best.rSum += r;
      best.gSum += g;
      best.bSum += b;
      best.count++;
    } else if (clusters.length < 48) {
      clusters.push({ rSum: r, gSum: g, bSum: b, count: 1 });
    }
  };

  for (let x = 0; x < width; x += step) {
    samplePixel(x, 0);
    if (height > 1) samplePixel(x, height - 1);
  }
  for (let y = 1; y < height - 1; y += step) {
    samplePixel(0, y);
    if (width > 1) samplePixel(width - 1, y);
  }

  if (clusters.length === 0) return null;
  clusters.sort((a, b) => b.count - a.count);
  const top = clusters[0];
  return [
    Math.round(top.rSum / top.count),
    Math.round(top.gSum / top.count),
    Math.round(top.bSum / top.count),
  ];
}

function applyDefringePasses(
  out: Uint8ClampedArray,
  cleared: Uint8Array,
  width: number,
  height: number,
  targetRgb: [number, number, number],
  maxDist: number,
  passes: number
): number {
  let extraRemoved = 0;
  const totalPasses = Math.max(0, Math.min(2, Math.round(passes)));
  if (totalPasses === 0) return 0;

  for (let pass = 0; pass < totalPasses; pass++) {
    const toClear: number[] = [];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const pIdx = y * width + x;
        if (cleared[pIdx]) continue;
        const idx = pIdx * 4;
        if (out[idx + 3] === 0) continue;

        const touchesCleared =
          (x > 0 && cleared[pIdx - 1] === 1) ||
          (x + 1 < width && cleared[pIdx + 1] === 1) ||
          (y > 0 && cleared[pIdx - width] === 1) ||
          (y + 1 < height && cleared[pIdx + width] === 1);
        if (!touchesCleared) continue;

        const dist = perceptualColorDistance(
          out[idx],
          out[idx + 1],
          out[idx + 2],
          targetRgb[0],
          targetRgb[1],
          targetRgb[2]
        );
        if (dist <= maxDist) {
          toClear.push(pIdx);
        }
      }
    }
    if (toClear.length === 0) break;
    for (const pIdx of toClear) {
      cleared[pIdx] = 1;
      const idx = pIdx * 4;
      out[idx] = 0;
      out[idx + 1] = 0;
      out[idx + 2] = 0;
      out[idx + 3] = 0;
      extraRemoved++;
    }
  }
  return extraRemoved;
}

/**
 * Automatically removes the dominant border background via border-seeded BFS flood fill,
 * smooth gradient absorption, optional interior pocket clearing, and anti-halo defringe.
 */
export function removeBorderBackground(
  source: Uint8ClampedArray,
  width: number,
  height: number,
  options: AutoBgRemoveOptions
): { data: Uint8ClampedArray; removedCount: number; detectedColor: [number, number, number] | null } {
  const out = new Uint8ClampedArray(source);
  const detectedColor = detectDominantBorderColor(source, width, height);
  if (!detectedColor) {
    return { data: out, removedCount: 0, detectedColor: null };
  }

  const tol = Math.max(0, Math.min(150, options.tolerance));
  const softTol = tol * 1.35;
  const maxStepDelta = Math.max(12, tol * 0.45);
  const totalPixels = width * height;
  const visited = new Uint8Array(totalPixels);
  const cleared = new Uint8Array(totalPixels);
  const queue = new Int32Array(totalPixels);
  let head = 0;
  let tail = 0;
  let removedCount = 0;

  const trySeed = (x: number, y: number) => {
    const pIdx = y * width + x;
    if (visited[pIdx]) return;
    const idx = pIdx * 4;
    if (source[idx + 3] === 0) {
      visited[pIdx] = 1;
      cleared[pIdx] = 1;
      queue[tail++] = pIdx;
      return;
    }
    const dist = perceptualColorDistance(
      source[idx],
      source[idx + 1],
      source[idx + 2],
      detectedColor[0],
      detectedColor[1],
      detectedColor[2]
    );
    if (dist <= tol) {
      visited[pIdx] = 1;
      cleared[pIdx] = 1;
      out[idx] = 0;
      out[idx + 1] = 0;
      out[idx + 2] = 0;
      out[idx + 3] = 0;
      removedCount++;
      queue[tail++] = pIdx;
    }
  };

  for (let x = 0; x < width; x++) {
    trySeed(x, 0);
    if (height > 1) trySeed(x, height - 1);
  }
  for (let y = 1; y < height - 1; y++) {
    trySeed(0, y);
    if (width > 1) trySeed(width - 1, y);
  }

  const tryExpand = (curIdx: number, nx: number, ny: number) => {
    const nIdx = ny * width + nx;
    if (visited[nIdx]) return;
    const nByte = nIdx * 4;
    if (source[nByte + 3] === 0) {
      visited[nIdx] = 1;
      cleared[nIdx] = 1;
      queue[tail++] = nIdx;
      return;
    }

    const cByte = curIdx * 4;
    const nr = source[nByte];
    const ng = source[nByte + 1];
    const nb = source[nByte + 2];

    const distToBg = perceptualColorDistance(
      nr,
      ng,
      nb,
      detectedColor[0],
      detectedColor[1],
      detectedColor[2]
    );

    const directMatch = distToBg <= tol;
    let gradientMatch = false;
    if (!directMatch && source[cByte + 3] > 0 && distToBg <= softTol) {
      const stepDelta = perceptualColorDistance(
        nr,
        ng,
        nb,
        source[cByte],
        source[cByte + 1],
        source[cByte + 2]
      );
      gradientMatch = stepDelta <= maxStepDelta;
    }

    if (directMatch || gradientMatch) {
      visited[nIdx] = 1;
      cleared[nIdx] = 1;
      out[nByte] = 0;
      out[nByte + 1] = 0;
      out[nByte + 2] = 0;
      out[nByte + 3] = 0;
      removedCount++;
      queue[tail++] = nIdx;
    }
  };

  while (head < tail) {
    const cur = queue[head++];
    const cx = cur % width;
    const cy = (cur - cx) / width;
    if (cx > 0) tryExpand(cur, cx - 1, cy);
    if (cx + 1 < width) tryExpand(cur, cx + 1, cy);
    if (cy > 0) tryExpand(cur, cx, cy - 1);
    if (cy + 1 < height) tryExpand(cur, cx, cy + 1);
  }

  // Optional interior enclosed pockets matching dominant border color
  if (options.includeInterior) {
    const interiorTol = tol * 0.85;
    for (let pIdx = 0; pIdx < totalPixels; pIdx++) {
      if (cleared[pIdx]) continue;
      const idx = pIdx * 4;
      if (out[idx + 3] === 0) continue;
      const dist = perceptualColorDistance(
        out[idx],
        out[idx + 1],
        out[idx + 2],
        detectedColor[0],
        detectedColor[1],
        detectedColor[2]
      );
      if (dist <= interiorTol) {
        cleared[pIdx] = 1;
        out[idx] = 0;
        out[idx + 1] = 0;
        out[idx + 2] = 0;
        out[idx + 3] = 0;
        removedCount++;
      }
    }
  }

  removedCount += applyDefringePasses(
    out,
    cleared,
    width,
    height,
    detectedColor,
    tol * 1.45,
    options.defringe
  );

  return { data: out, removedCount, detectedColor };
}

/**
 * Removes pixels matching the color at `(startX, startY)` either contiguously (flood fill)
 * or globally across the entire image, with optional anti-halo defringe.
 */
export function removeColorAtPoint(
  source: Uint8ClampedArray,
  width: number,
  height: number,
  startX: number,
  startY: number,
  options: PointBgRemoveOptions
): { data: Uint8ClampedArray; removedCount: number } {
  const out = new Uint8ClampedArray(source);
  if (startX < 0 || startY < 0 || startX >= width || startY >= height) {
    return { data: out, removedCount: 0 };
  }

  const startByte = (startY * width + startX) * 4;
  if (source[startByte + 3] === 0) {
    return { data: out, removedCount: 0 };
  }

  const targetRgb: [number, number, number] = [
    source[startByte],
    source[startByte + 1],
    source[startByte + 2],
  ];
  const tol = Math.max(0, Math.min(150, options.tolerance));
  const totalPixels = width * height;
  const cleared = new Uint8Array(totalPixels);
  let removedCount = 0;

  if (!options.contiguous) {
    for (let pIdx = 0; pIdx < totalPixels; pIdx++) {
      const idx = pIdx * 4;
      if (out[idx + 3] === 0) continue;
      const dist = perceptualColorDistance(
        out[idx],
        out[idx + 1],
        out[idx + 2],
        targetRgb[0],
        targetRgb[1],
        targetRgb[2]
      );
      if (dist <= tol) {
        cleared[pIdx] = 1;
        out[idx] = 0;
        out[idx + 1] = 0;
        out[idx + 2] = 0;
        out[idx + 3] = 0;
        removedCount++;
      }
    }
  } else {
    const visited = new Uint8Array(totalPixels);
    const queue = new Int32Array(totalPixels);
    let head = 0;
    let tail = 0;
    const seed = startY * width + startX;
    visited[seed] = 1;
    cleared[seed] = 1;
    out[startByte] = 0;
    out[startByte + 1] = 0;
    out[startByte + 2] = 0;
    out[startByte + 3] = 0;
    removedCount++;
    queue[tail++] = seed;

    const tryPush = (nx: number, ny: number) => {
      const nIdx = ny * width + nx;
      if (visited[nIdx]) return;
      const idx = nIdx * 4;
      if (source[idx + 3] === 0) return;
      const dist = perceptualColorDistance(
        source[idx],
        source[idx + 1],
        source[idx + 2],
        targetRgb[0],
        targetRgb[1],
        targetRgb[2]
      );
      if (dist <= tol) {
        visited[nIdx] = 1;
        cleared[nIdx] = 1;
        out[idx] = 0;
        out[idx + 1] = 0;
        out[idx + 2] = 0;
        out[idx + 3] = 0;
        removedCount++;
        queue[tail++] = nIdx;
      }
    };

    while (head < tail) {
      const cur = queue[head++];
      const cx = cur % width;
      const cy = (cur - cx) / width;
      if (cx > 0) tryPush(cx - 1, cy);
      if (cx + 1 < width) tryPush(cx + 1, cy);
      if (cy > 0) tryPush(cx, cy - 1);
      if (cy + 1 < height) tryPush(cx, cy + 1);
    }
  }

  removedCount += applyDefringePasses(
    out,
    cleared,
    width,
    height,
    targetRgb,
    tol * 1.4,
    options.defringe
  );

  return { data: out, removedCount };
}
