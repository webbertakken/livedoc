// The daily image job (docs/specs/009-elements/images.md, "Retention"): sweep unused images, read from the
// images each document's room says it holds (document_images).

import { deleteOldUnusedImages } from '../db/image-retention';
import type { Env } from '../types';

// An image is reaped once nothing has held it for this long, counted from its upload or from when it was last let go:
// a fresh upload that isn't on the canvas yet, and one just taken out, are out of reach.
export const UNUSED_IMAGE_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

export async function runImageRetention(env: Env, now: number): Promise<void> {
  const cutoff = now - UNUSED_IMAGE_RETENTION_MS;
  try {
    const count = await deleteOldUnusedImages(env, cutoff);
    console.log(`image sweep: deleted ${count} images older than ${cutoff}`);
  } catch (err) {
    console.error('image sweep failed', err);
  }
}
