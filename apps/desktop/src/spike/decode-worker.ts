import { materialEntries, materialReport, materialWarning, modelInfo } from '@opensekai/contracts';
import { inspectContainer } from '@opensekai/renderer/spike';

export interface DecodeRequest {
  readonly bytes: ArrayBuffer;
  readonly maxTextureSize: 1024 | 2048;
}

export type DecodeResponse =
  | {
      readonly ok: true;
      readonly bytes: ArrayBuffer;
      readonly extensions: readonly string[];
      readonly materialWarningText: string | null;
      readonly bitmaps: readonly (ImageBitmap | null)[];
      readonly workerInspectMs: number;
      readonly workerDecodeMs: number;
    }
  | { readonly ok: false; readonly error: string };

interface GlbJson {
  images?: Array<{ bufferView?: number; mimeType?: string }>;
  bufferViews?: Array<{ byteOffset?: number; byteLength: number }>;
}

const imageBitmapOptions = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' } as const;

function locateBinChunk(bytes: ArrayBuffer): Uint8Array | null {
  const view = new DataView(bytes);
  if (view.byteLength < 20) return null;
  const jsonLen = view.getUint32(12, true);
  const binHeaderOffset = 20 + jsonLen;
  if (binHeaderOffset + 8 > view.byteLength) return null;
  const binLen = view.getUint32(binHeaderOffset, true);
  const binType = view.getUint32(binHeaderOffset + 4, true);
  if (binType !== 0x004e4942 || binHeaderOffset + 8 + binLen > view.byteLength) return null;
  return new Uint8Array(bytes, binHeaderOffset + 8, binLen);
}

async function decodeAndResize(slice: Uint8Array, mimeType: string, maxTextureSize: 1024 | 2048): Promise<ImageBitmap> {
  const copy = slice.slice();
  const blob = new Blob([copy], { type: mimeType });
  const bitmap = await createImageBitmap(blob, imageBitmapOptions);
  const longest = Math.max(bitmap.width, bitmap.height);
  if (longest <= maxTextureSize) return bitmap;
  try {
    const resized = await createImageBitmap(bitmap, {
      ...imageBitmapOptions,
      resizeWidth: Math.max(1, Math.round((bitmap.width * maxTextureSize) / longest)),
      resizeHeight: Math.max(1, Math.round((bitmap.height * maxTextureSize) / longest)),
      resizeQuality: 'high',
    });
    bitmap.close();
    return resized;
  } catch (error) {
    bitmap.close();
    throw error;
  }
}

async function decodeImagesInWorker(
  glb: GlbJson,
  bin: Uint8Array | null,
  maxTextureSize: 1024 | 2048,
): Promise<(ImageBitmap | null)[]> {
  const images = glb.images ?? [];
  const views = glb.bufferViews ?? [];
  const bitmaps: (ImageBitmap | null)[] = new Array(images.length).fill(null);

  let cursor = 0;
  const workerCount = Math.min(2, images.length);
  const runQueue = async () => {
    while (cursor < images.length) {
      const index = cursor++;
      const img = images[index];
      if (!bin || img?.bufferView === undefined) continue;
      const bv = views[img.bufferView];
      if (!bv) continue;
      const offset = bv.byteOffset ?? 0;
      const slice = bin.subarray(offset, offset + bv.byteLength);
      bitmaps[index] = await decodeAndResize(slice, img.mimeType ?? 'image/png', maxTextureSize);
    }
  };

  try {
    await Promise.all(Array.from({ length: workerCount }, () => runQueue()));
    return bitmaps;
  } catch (error) {
    for (const bmp of bitmaps) bmp?.close();
    throw error;
  }
}

self.onmessage = async (event: MessageEvent<DecodeRequest>) => {
  const { bytes, maxTextureSize } = event.data;
  try {
    const inspectStart = performance.now();
    const { extensions, json } = inspectContainer(bytes);
    const materialWarningText = materialWarning(materialReport(json));
    // Run the same metadata scans off the main thread that assets.ts runs on the main thread.
    modelInfo(json);
    materialEntries(json);
    const workerInspectMs = Math.round((performance.now() - inspectStart) * 10) / 10;

    const decodeStart = performance.now();
    const glb = json as GlbJson;
    const bin = locateBinChunk(bytes);
    const bitmaps = await decodeImagesInWorker(glb, bin, maxTextureSize);
    const workerDecodeMs = Math.round((performance.now() - decodeStart) * 10) / 10;

    const transferables: Transferable[] = [bytes];
    for (const bmp of bitmaps) if (bmp) transferables.push(bmp);

    const reply: DecodeResponse = {
      ok: true,
      bytes,
      extensions,
      materialWarningText,
      bitmaps,
      workerInspectMs,
      workerDecodeMs,
    };
    (self as unknown as Worker).postMessage(reply, transferables);
  } catch (error) {
    const reply: DecodeResponse = {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
    (self as unknown as Worker).postMessage(reply);
  }
};