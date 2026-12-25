// The pictures stored under an older strip rule (docs/specs/009-elements/images.md "What a stored picture holds"):
// each minute a few of them are read, stripped by today's rule and put back in their place, under the same id. The
// row remembers the rule its bytes passed, so each is looked at once, and a stricter rule later reaches them again.
// Only numbers are logged, never whose picture it was.
import {
  IMAGE_STRIP_RULE,
  sniffImageType,
  strippedImage,
  type AcceptedImageType,
} from '@livedoc/api-schema';
import { hasImageStore } from './gallery-store';
import type { Env } from './types';

/** (default) Pictures one run looks at, one after the other: each may be 10 MB. Safe range 1 to 50. */
export const IMAGE_STRIP_BATCH = 20;

export type ImageStripSweep = {
  checked: number;
  /** Those that held more than their picture, by type. */
  rewritten: Partial<Record<AcceptedImageType, number>>;
  /** Those whose bytes hold no picture that can be read: left as they are. */
  unreadable: number;
  /** Rows whose bytes are gone. */
  gone: number;
  /** Those that could not be read or written now: looked at again by the next run. */
  failed: number;
};

const same = (a: Uint8Array, b: Uint8Array): boolean =>
  a.length === b.length && a.every((byte, at) => byte === b[at]);

export async function sweepImageStrip(env: Env): Promise<ImageStripSweep> {
  const sweep: ImageStripSweep = {
    checked: 0,
    rewritten: {},
    unreadable: 0,
    gone: 0,
    failed: 0,
  };
  if (!hasImageStore(env)) return sweep;
  const { results } = await env.DB.prepare('SELECT id FROM images WHERE strip_rule < ? LIMIT ?')
    .bind(IMAGE_STRIP_RULE, IMAGE_STRIP_BATCH)
    .all<{ id: string }>();
  for (const { id } of results) {
    sweep.checked += 1;
    try {
      await stripStored(env, id, sweep);
    } catch (error) {
      sweep.failed += 1;
      console.error('[images] strip.failed', { error: String(error) });
    }
  }
  if (sweep.checked > 0) console.info('[images] strip.swept', sweep);
  return sweep;
}

async function stripStored(
  env: Env & { IMAGES: R2Bucket },
  id: string,
  sweep: ImageStripSweep,
): Promise<void> {
  const passed = (bytes?: number) =>
    env.DB.prepare(
      bytes === undefined
        ? 'UPDATE images SET strip_rule = ?2 WHERE id = ?1'
        : 'UPDATE images SET strip_rule = ?2, byte_size = ?3 WHERE id = ?1',
    )
      .bind(id, IMAGE_STRIP_RULE, ...(bytes === undefined ? [] : [bytes]))
      .run();
  const object = await env.IMAGES.get(id);
  if (!object) {
    sweep.gone += 1;
    await passed();
    return;
  }
  const bytes = new Uint8Array(await object.arrayBuffer());
  const type = sniffImageType(bytes);
  const stripped = type && (await strippedImage(type, bytes));
  if (!stripped) {
    sweep.unreadable += 1;
    await passed();
    return;
  }
  if (same(bytes, stripped)) {
    await passed();
    return;
  }
  // Only over the bytes that were read: a picture deleted meanwhile never comes back.
  const put = await env.IMAGES.put(id, stripped, {
    httpMetadata: object.httpMetadata,
    customMetadata: object.customMetadata,
    onlyIf: { etagMatches: object.etag },
  });
  if (!put) throw new Error('the stored bytes changed meanwhile');
  sweep.rewritten[type] = (sweep.rewritten[type] ?? 0) + 1;
  await passed(stripped.length);
}
