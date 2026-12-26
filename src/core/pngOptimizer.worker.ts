import { optimizePngBuffer } from './pngOptimizer';

interface WorkerRequest {
  id: number;
  path: string;
  buffer: ArrayBuffer;
  skipPbrPalette: boolean;
}

self.addEventListener('message', async (ev: MessageEvent<WorkerRequest>) => {
  const { id, path, buffer, skipPbrPalette } = ev.data;
  try {
    const result = await optimizePngBuffer(buffer, path, { skipPbrPalette });
    (self as unknown as Worker).postMessage({ id, result }, [result.buffer]);
  } catch {
    (self as unknown as Worker).postMessage(
      {
        id,
        result: {
          buffer,
          originalBytes: buffer.byteLength,
          optimizedBytes: buffer.byteLength,
          colorTypeUsed: -1,
          skipped: true,
        },
      },
      [buffer]
    );
  }
});
