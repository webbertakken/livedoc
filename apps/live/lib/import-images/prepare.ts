// Decode, plan, encode and pick the bytes to store for one imported image
// (docs/specs/020-import-export/import-image-pipeline.md).
// The DOM work sits behind the injected codec, so this runs under Node.

import { MAX_IMAGE_BYTES, sniffImageType, strippedImage } from '@livedoc/api-schema';
import { liesTurned } from '../upright-photo';
import { IMPORT_IMAGE_JPEG_QUALITY, IMPORT_IMAGE_WEBP_QUALITY } from './constants';
import { fallbackOutputType, planImageEncoding } from './policy';
import type {
  DecodedImage,
  DisplayHint,
  ImageCodec,
  ImportImageFailure,
  PreparedImportImage,
} from './types';

type PrepareResult =
  (PreparedImportImage & { ok: true }) | { ok: false; failure: ImportImageFailure };

const fail = (failure: ImportImageFailure): PrepareResult => ({ ok: false, failure });

export async function prepareImportImage(
  bytes: Uint8Array,
  mimeType: string,
  hint: DisplayHint | undefined,
  codec: ImageCodec,
): Promise<PrepareResult> {
  const original = new Blob([bytes as Uint8Array<ArrayBuffer>], { type: mimeType });
  let decoded: DecodedImage | null;
  try {
    decoded = await codec.decode(original, mimeType);
  } catch {
    decoded = null;
  }
  if (!decoded) return fail('unsupported');

  try {
    const plan = planImageEncoding({
      mimeType,
      width: decoded.width,
      height: decoded.height,
      byteLength: bytes.byteLength,
      hint,
    });
    let chosen = original;
    let width = decoded.width;
    let height = decoded.height;
    if (plan.action === 'encode') {
      const encoded = await encodeWithFallback(decoded, plan.width, plan.height, mimeType, codec);
      if (!encoded) return fail('unsupported');
      // A photo that lies turned was drawn upright: its own bytes would lie on their side once stored.
      const keep = plan.keepIfSmaller && original.size <= encoded.size && !liesTurned(bytes);
      if (!keep) {
        chosen = encoded;
        width = plan.width;
        height = plan.height;
      }
    }
    return await finalise(chosen, width, height);
  } finally {
    decoded.close();
  }
}

async function encodeWithFallback(
  decoded: DecodedImage,
  width: number,
  height: number,
  sourceMime: string,
  codec: ImageCodec,
): Promise<Blob | null> {
  try {
    const webp = await codec.encode(
      decoded,
      width,
      height,
      'image/webp',
      IMPORT_IMAGE_WEBP_QUALITY,
    );
    if (webp?.type === 'image/webp') return webp;
    // No WebP from the canvas or the WASM encoder: the widely encodable fallback.
    const type = fallbackOutputType(sourceMime);
    const quality = type === 'image/jpeg' ? IMPORT_IMAGE_JPEG_QUALITY : 1;
    return await codec.encode(decoded, width, height, type, quality);
  } catch {
    return null;
  }
}

// The gallery only takes accepted types under the per-file cap; check the
// bytes themselves, not what the encoder claimed. The picture alone of them is
// stored (docs/specs/009-elements/images.md "What a stored picture holds"),
// in the gallery and in a document of This Browser alike.
async function finalise(blob: Blob, width: number, height: number): Promise<PrepareResult> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const mimeType = sniffImageType(bytes);
  if (!mimeType) return fail('unsupported');
  if (blob.size > MAX_IMAGE_BYTES) return fail('too-large');
  const picture = await strippedImage(mimeType, bytes);
  if (!picture) return fail('unsupported');
  return {
    ok: true,
    blob: new Blob([picture], { type: mimeType }),
    mimeType,
    width,
    height,
  };
}
