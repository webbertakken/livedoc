// The mark faces a PDF's bake sets words in (docs/specs/035-pdf-documents/files-print-and-sync.md "Repository sync",
// The mark faces): GET /api/pdf/faces/<sha256> answers each face `MARK_FACE_HASHES` names, from the worker's static
// assets (wrangler.toml `[assets]`, written by scripts/mark-faces.ts), immutable and with no sign-in, as every host
// serves it. Any other key names nothing.
import { CORS_HEADERS, json, methodNotAllowed } from '../responses';
import type { RouteContext } from './context';

// The table is loaded on the first face asked for, so it adds nothing to the api's start-up.
let faceKeys: Promise<ReadonlySet<string>> | null = null;
const knownFaces = () =>
  (faceKeys ??= import('@livedoc/pdf-documents/mark-face-hashes').then(
    ({ MARK_FACE_HASHES }) => new Set(Object.values(MARK_FACE_HASHES)),
  ));

/** A face's bytes never change under its key: a year, immutable, for anyone. */
export const FACE_CACHE_CONTROL = 'public, max-age=31536000, immutable';

export async function serveMarkFace(ctx: RouteContext, key: string): Promise<Response> {
  if (ctx.request.method !== 'GET') return methodNotAllowed();
  if (!(await knownFaces()).has(key)) return json({ error: 'face_not_found' }, { status: 404 });
  const faces = ctx.env.MARK_FACES;
  if (!faces) {
    console.warn(`[pdf] face-unavailable key=${key.slice(0, 8)}`);
    return json({ error: 'faces_unavailable' }, { status: 503 });
  }
  const held = await faces.fetch(new Request(`https://mark-faces/${key}.woff2`));
  if (!held.ok) {
    // A key the table names but the build did not write: the build and the table disagree.
    console.warn(`[pdf] face-missing key=${key.slice(0, 8)} status=${held.status}`);
    return json({ error: 'face_not_found' }, { status: 404 });
  }
  return new Response(held.body, {
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'font/woff2',
      'Cache-Control': FACE_CACHE_CONTROL,
      ETag: `"${key}"`,
    },
  });
}
