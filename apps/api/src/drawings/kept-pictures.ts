// A picture is drawn once for each state of what it shows (docs/specs/006-document/document-snapshots.md "Drawn
// once"). Kept in the data centre's cache, under a name of this Worker's own that no request from outside can reach:
// it costs nothing to keep, empties itself, and a document's room lies in one place, so one copy serves every reader.
//
// It is asked only once the caller has passed the document's gate, and its key says for whom the picture was drawn.
import type { Picture } from './draw-on-server';

const STORE = 'drawn-pictures';
/** How long a picture is kept while nothing changes: a sheet's TODAY() moves on without a change. */
export const KEPT_SECONDS = 3600;
const TYPE_HEADER = 'X-Picture-Type';
// What a file's answer says about it, as JSON in ASCII: a header holds nothing else.
const FILE_HEADERS = 'X-File-Headers';
const asciiJson = (value: unknown) =>
  JSON.stringify(value).replace(
    /[^\x20-\x7e]/g,
    (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
const MIME = {
  svg: 'image/svg+xml',
  png: 'image/png',
  file: 'application/octet-stream',
  'too-large': 'text/plain',
} as const;

export type PictureKey = {
  documentId: string;
  tabId: string;
  /** Which picture of the tab, and for whom: what else its drawing depends on. */
  of: string;
  /** What it was drawn from; anything that changes the picture changes this. */
  version: string;
};

/** What was drawn, and whether the next reader with the same key may have it. Null: nothing to show. */
export type Drawn = { picture: Picture | null; keep: boolean };

const addressOf = (key: PictureKey) =>
  `https://drawn-pictures.internal/${[key.documentId, key.tabId, key.of, key.version].map(encodeURIComponent).join('/')}`;

// Readers who ask while a picture is being drawn wait for that one. One document's readers share one room, so a
// promise never crosses from one request's Worker to another's.
const drawing = new Map<string, Promise<Drawn>>();

async function read(address: string): Promise<Picture | null> {
  if (typeof caches === 'undefined') return null;
  try {
    const hit = await (await caches.open(STORE)).match(address);
    const type = hit?.headers.get(TYPE_HEADER);
    if (!hit || !type) return null;
    if (type === 'svg') return { type, body: await hit.text() };
    const bytes = new Uint8Array(await hit.arrayBuffer());
    if (type === 'png') return { type, body: bytes };
    if (type === 'file')
      return {
        type,
        body: bytes,
        headers: JSON.parse(hit.headers.get(FILE_HEADERS) ?? '{}') as Record<string, string>,
      };
    return { type: 'too-large' };
  } catch (error) {
    console.warn('[drawing] kept picture unreadable', { error: String(error) });
    return null;
  }
}

async function write(address: string, picture: Picture): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    const store = await caches.open(STORE);
    await store.put(
      address,
      new Response(picture.type === 'too-large' ? '' : picture.body, {
        headers: {
          'Content-Type': MIME[picture.type],
          'Cache-Control': `max-age=${KEPT_SECONDS}`,
          [TYPE_HEADER]: picture.type,
          ...(picture.type === 'file' && picture.headers
            ? { [FILE_HEADERS]: asciiJson(picture.headers) }
            : {}),
        },
      }),
    );
  } catch (error) {
    // Best effort: the picture is still answered, and the next reader draws it again.
    console.warn('[drawing] picture not kept', { error: String(error) });
  }
}

/** The picture kept under `key`, or the one `draw` makes, kept for the next reader. */
export async function keptPicture(
  key: PictureKey,
  draw: () => Promise<Drawn>,
  defer?: (work: Promise<unknown>) => void,
): Promise<Picture | null> {
  const address = addressOf(key);
  const kept = await read(address);
  if (kept) {
    console.info('[drawing] kept', { documentId: key.documentId, tabId: key.tabId, of: key.of });
    return kept;
  }
  const running = drawing.get(address);
  const shared = running && (await running);
  if (shared?.keep) return shared.picture;

  const started = draw();
  drawing.set(address, started);
  try {
    const { picture, keep } = await started;
    if (picture && keep) {
      const written = write(address, picture);
      if (defer) defer(written);
      else await written;
    }
    return picture;
  } finally {
    if (drawing.get(address) === started) drawing.delete(address);
  }
}
