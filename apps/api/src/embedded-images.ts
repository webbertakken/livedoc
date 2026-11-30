// The images a server-drawn picture of a tab inlines (docs/specs/006-document/document-snapshots.md): the Explorer
// snapshot, the live image and a spreadsheet's sheet drawn, each from R2 under one budget.
import { embedTabImages } from '@livedoc/api-schema';
import type { Tab } from '@livedoc/document';
import { servableImageIds } from './db';
import { imageRefIds } from './image-refs/extract';
import type { DocumentEnv } from './types';

// Ceiling on the raw image bytes inlined into one snapshot. The renderer
// embeds each referenced image as a base64 data URL (so the SVG is
// self-contained for the Explorer preview + the public live image), which
// inflates the cached/streamed SVG by ~1.33×. Without a cap a document full
// of large photos would produce a multi-megabyte thumbnail that's slow to
// cache and stream in the Explorer grid; images that would push past the
// budget fall back to their placeholder instead.
const IMAGE_EMBED_BUDGET_BYTES = 3 * 1024 * 1024;

// Read each image element's bytes from R2 and return them keyed by imageId
// as base64 data URLs, ready for the renderer to inline. The shared embedder
// (@livedoc/api-schema embedTabImages) reads ids in document order until
// IMAGE_EMBED_BUDGET_BYTES is spent, after which (or on a missing object) the
// element keeps its placeholder. R2 is the same store the authenticated image
// endpoint reads (key = imageId), so a shared document's images embed without
// re-auth, and the same rule decides which: only an image the document may serve
// (docs/specs/009-elements/images.md, "Placement grants") is read, one query for the tab.
export async function loadEmbeddedImages(
  env: DocumentEnv,
  documentId: string,
  tab: Tab,
): Promise<Map<string, string>> {
  const images = env.IMAGES;
  if (!images) return new Map();
  // The elements' images; a tab's stored pages are read as nothing (editor-modes.md "Stored in Pages").
  const ids = imageRefIds(tab.elements);
  const servable = await servableImageIds(env, documentId, ids);
  if (servable.size < ids.length) {
    console.warn('[images] not servable by document', {
      documentId,
      refused: ids.filter((id) => !servable.has(id)),
    });
  }
  return embedTabImages(
    tab,
    async (id) => {
      if (!servable.has(id)) return null;
      const object = await images.get(id);
      if (!object) return null;
      return {
        bytes: await object.arrayBuffer(),
        contentType: object.httpMetadata?.contentType ?? null,
      };
    },
    { totalBudgetBytes: IMAGE_EMBED_BUDGET_BYTES },
  );
}
