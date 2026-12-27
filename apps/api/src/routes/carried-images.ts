// The pictures a create carries from other documents (docs/specs/009-elements/images.md "Placement grants", "Carried by
// a create"): a version's Make a copy, a Duplicate and a comparison are made in the browser and seeded as a new
// document, which names them in `imagesFrom`. The new document may serve what it took of those the maker reads there,
// and never what the source could not serve itself.
import { TextDocumentState } from '@livedoc/text-documents';
import { isKeyId, levelAtLeast, parseStoredLevel } from '@livedoc/api-schema';
import { getDocumentMeta } from '../db';
import { imageGrantCopyStatements } from '../db/image-grants';
import { documentRoom } from '../document-room/document-client';
import { isGalleryImageId } from '../image-refs/extract';
import type { TextDocumentSeed } from '../text-documents/seed-text-documents';
import { gateGrant, type RouteContext } from './context';

/** (default) A comparison names two documents; nothing names more. */
const CARRIED_SOURCES_MAX = 2;

/** The documents a create says its pictures come from; anything else names none. */
export function carriedFrom(raw: unknown): string[] {
  return Array.isArray(raw)
    ? [...new Set(raw.filter((id): id is string => isKeyId(id)))].slice(0, CARRIED_SOURCES_MAX)
    : [];
}

// Every gallery id under an element's, a page's or a sheet object's `imageId`, and a cell's `img`.
function addImageIds(value: unknown, into: Set<string>): void {
  if (Array.isArray(value)) for (const entry of value) addImageIds(entry, into);
  else if (typeof value === 'object' && value !== null)
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      const id =
        key === 'imageId' ? entry : key === 'img' ? (entry as { id?: unknown } | null)?.id : null;
      if (isGalleryImageId(id)) into.add(id);
      else addImageIds(entry, into);
    }
}

function seededImageIds(seed: {
  tabs: unknown;
  sheets: unknown;
  textDocuments: readonly TextDocumentSeed[];
}): string[] {
  const ids = new Set<string>();
  addImageIds([seed.tabs, seed.sheets], ids);
  for (const text of seed.textDocuments)
    if ('state' in text) {
      const doc = TextDocumentState.loadStanding([text.state]);
      for (const id of TextDocumentState.galleryImages(doc)) if (isGalleryImageId(id)) ids.add(id);
      doc.destroy();
    }
  return [...ids];
}

/** Grants the new document the pictures it took from `sources`; a source the maker cannot read gives none. */
export async function carryImages(
  ctx: RouteContext,
  documentId: string,
  sources: readonly string[],
  seed: Parameters<typeof seededImageIds>[0],
): Promise<void> {
  if (sources.length === 0) return;
  const ids = seededImageIds(seed);
  if (ids.length === 0) return;
  const { env } = ctx;
  for (const sourceId of sources) {
    const source = await getDocumentMeta(env, sourceId);
    const grant = source && (await gateGrant(ctx, sourceId, source.ownerId, source.teamId));
    if (!grant) {
      console.warn('[images] carried from unreadable', { documentId, sourceId });
      continue;
    }
    const readable = await documentRoom(env, sourceId).readableImages(ids, {
      onlyTabId: grant.tabScope,
      versions: levelAtLeast(parseStoredLevel(grant.role), 'edit'),
    });
    const granted = imageGrantCopyStatements(env, sourceId, documentId, readable, Date.now());
    if (granted.length > 0) await env.DB.batch(granted);
    console.info('[images] carried', { documentId, sourceId, count: readable.length });
  }
}
