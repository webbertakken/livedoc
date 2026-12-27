import { fileURLToPath } from 'node:url';
import { defineProject } from '@livedoc/vitest-config';

// The identity, token and share-link modules are held at 100% — not as a
// coverage vanity number, but because they are the only code in the repo that
// answers "who is this caller" and "may they open this document" (and, with
// the image reference index, "may this picture be deleted"). Everything
// else in the worker fails visibly; these fail by serving the right response
// to the wrong person, which no amount of production monitoring notices.
//
// Per-glob thresholds, so the bar applies file by file: a new module dropped
// into src/auth/ is held to the same standard on the commit that adds it,
// rather than being averaged away by its neighbours. The rest of the worker
// has no threshold yet (docs/specs/003-system-architecture/testing.md) — this is the first ratchet, not the last.
const GATE_KEEPERS = [
  'src/auth/**',
  'src/api-token-row.ts',
  'src/db/api-tokens.ts',
  'src/db/share.ts',
  'src/db/shared.ts',
  'src/db/ws-tickets.ts',
  'src/room-access.ts',
  'src/room-admission.ts',
  'src/document-room/room-admissions.ts',
  'src/routes/share.ts',
  // Link previews name a shared document (docs/specs/013-workspace/share-link-previews.md).
  'src/routes/share-preview.ts',
  'src/routes/shared.ts',
  'src/routes/tokens.ts',
  'src/routes/document-share-routes.ts',
  // The image reference index and the sweep that trusts it: a gap here
  // deletes a picture someone placed (docs/specs/009-elements/images.md).
  'src/image-refs/**',
  'src/db/image-refs.ts',
  // Which documents may serve an image they don't own ("Placement grants").
  'src/db/image-grants.ts',
  'src/db/image-retention.ts',
  // What a document holds without showing it, and the rooms asked for it ("What holds an image").
  'src/holds/**',
  'src/db/image-holds.ts',
  'src/live-versions/version-holds.ts',
  'src/routes/carried-images.ts',
  'src/db/document-removal.ts',
  // The blob store and a PDF document's doors: who may read a file's bytes, and which bytes a tab may name
  // (docs/specs/006-document/blob-store.md).
  'src/blob-store/allowance.ts',
  'src/blob-store/blob-parts.ts',
  'src/blob-store/blob-retention.ts',
  'src/blob-store/blob-store.ts',
  'src/blob-store/keep-blob.ts',
  'src/blob-store/tab-blobs.ts',
  'src/db/blobs.ts',
  'src/db/blob-gives.ts',
  'src/db/blob-uploads.ts',
  'src/pdf-documents/**',
  // Who may change a live tab, judged where it is stored (kinds-outside-the-canvas.md "The level an update asks").
  'src/live-tabs/room-live-tabs.ts',
  // What a Viewer of a text document receives: no comment, no author (review.md "What a Viewer receives").
  'src/text-documents/room-viewer-copies.ts',
  'src/document-room/room-reader-ops.ts',
  'src/routes/blob-door.ts',
  'src/routes/blob-store-routes.ts',
  'src/routes/blob-upload-routes.ts',
  'src/routes/document-file-routes.ts',
  'src/routes/pdf-document-routes.ts',
];

export default defineProject({
  // The Workers runtime's own module, which node has not: the Durable Object base class the rooms extend
  // (src/test-cloudflare-workers.ts); and the shaper's Worker entry.
  resolve: {
    alias: {
      'cloudflare:workers': fileURLToPath(
        new URL('./src/test-cloudflare-workers.ts', import.meta.url),
      ),
      // The shaper's Worker entry imports its binary as a compiled module, which only wrangler hands
      // (src/test-worker-harfbuzz.ts).
      '@livedoc/pdf-documents/worker-harfbuzz': fileURLToPath(
        new URL('./src/test-worker-harfbuzz.ts', import.meta.url),
      ),
      // The reader's Worker entry imports its binary as a compiled module too (src/test-worker-reader.ts).
      '@livedoc/pdf-documents/worker-reader': fileURLToPath(
        new URL('./src/test-worker-reader.ts', import.meta.url),
      ),
    },
  },
  test: {
    coverage: {
      thresholds: Object.fromEntries(
        GATE_KEEPERS.map((glob) => [
          glob,
          { statements: 100, branches: 100, functions: 100, lines: 100 },
        ]),
      ),
    },
  },
});
