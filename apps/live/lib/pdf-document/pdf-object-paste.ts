// A copy of pictures and shapes put on a page (docs/specs/035-pdf-documents/objects.md "Arranging": Paste, Duplicate,
// Where a paste lands, What a paste refuses): each picture it names kept for the document first, sent once and only
// where the document is not known to hold it, a picture whose bytes are not its key's left out; then every object
// moved as where a paste lands says, held on the page, and stood above every object of the page in its own order, one
// rank apart, written as one step. A picture not kept refuses the paste whole, in the words of a picture added.
import { blobKeyOf, type BlobKey } from '@livedoc/document';
import {
  ObjectClipboard,
  PageView,
  type ObjectBounds,
  type ObjectClip,
  type PagePoint,
  type PageInfo,
  type PdfEngine,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { PdfClipboard } from './pdf-clipboard';
import { PAGE_PICTURE_COPY } from './pdf-page-picture';
import { pictureSendRefusal, type FieldPictureSend } from './pdf-field-picture';
import { orderedObjects } from './usePdfObjectOrder';
import { pageBoxOf } from './usePdfPictures';
import type { PdfObjectEdits } from './usePdfObjectEdits';
import type { ObjectCopying } from './usePdfObjectWrites';

/** Why a paste wrote nothing. */
export type PasteRefusal = 'pictures' | 'files_full' | 'too_large' | 'failed';

/** What a paste refused says, by why, in the words of a picture added (objects.md "Errors"). */
export const PASTE_REFUSAL_COPY: Readonly<Record<PasteRefusal, string>> = {
  pictures: PAGE_PICTURE_COPY.unreadable,
  files_full: PAGE_PICTURE_COPY.files_full,
  too_large: PAGE_PICTURE_COPY.too_large,
  failed: PAGE_PICTURE_COPY.failed,
};

export type PasteResult =
  | { readonly ok: true; readonly count: number }
  | { readonly ok: false; readonly reason: PasteRefusal };

/** Where a copy is put: the open document's tab, its engine, pages and edits, and how a picture is sent for it. */
export type PasteTarget = {
  readonly tab: string;
  readonly engine: Pick<PdfEngine, 'pageMatrix' | 'pageObjects'>;
  readonly pages: readonly Pick<PageInfo, 'width' | 'height'>[];
  readonly edits: Pick<PdfObjectEdits, 'removed' | 'added' | 'orders' | 'addCopies'>;
  /** Sends a picture's bytes for the document; null where the deployment stores no files. */
  readonly send: FieldPictureSend | null;
};

/** A page's box in page space and its way right and down as it reads upright; null where it is not read. */
export async function pageLanding(
  engine: Pick<PdfEngine, 'pageMatrix'>,
  pages: readonly Pick<PageInfo, 'width' | 'height'>[],
  page: number,
): Promise<{ box: ObjectBounds; down: PagePoint } | null> {
  const info = pages[page];
  const matrix = info ? await engine.pageMatrix(page) : null;
  const box = matrix && info ? pageBoxOf(matrix, info) : null;
  const origin = matrix && PageView.toPage(matrix, { x: 0, y: 0 });
  const across = matrix && PageView.toPage(matrix, { x: 1, y: 1 });
  if (!box || !origin || !across) return null;
  return { box, down: { x: across.x - origin.x, y: across.y - origin.y } };
}

/**
 * The pictures of `keys` kept for `target`'s document, each sent once from `pictures` and only where it is not known
 * to be: the keys that are, or why one is not. A picture whose bytes are not its key's is left out.
 */
export async function keepPictures(
  keys: ReadonlySet<BlobKey>,
  pictures: ObjectClip['pictures'],
  target: Pick<PasteTarget, 'tab' | 'send'>,
): Promise<{ ok: true; kept: ReadonlySet<BlobKey> } | { ok: false; reason: PasteRefusal }> {
  const kept = new Set<BlobKey>();
  for (const key of keys) {
    if (PdfClipboard.isKept(target.tab, key)) {
      kept.add(key);
      continue;
    }
    const bytes = pictures.get(key);
    if (!bytes) continue;
    const own = new Uint8Array(bytes);
    if ((await blobKeyOf(own)) !== key) {
      debugLog(`[pdf] objects-paste-refused reason=pictures key=${key.slice(0, 8)}`);
      continue;
    }
    if (!target.send) return { ok: false, reason: 'failed' };
    try {
      await target.send(key, own);
    } catch (error) {
      return { ok: false, reason: pictureSendRefusal(error) };
    }
    PdfClipboard.markKept(target.tab, key);
    kept.add(key);
  }
  return { ok: true, kept };
}

/** `clip` put on `page` of `target`, `steps` of PDF_PASTE_OFFSET_PT from where it was copied, as `how` says. */
export async function pasteObjects(
  clip: Pick<ObjectClip, 'objects' | 'pictures'>,
  target: PasteTarget,
  page: number,
  steps: number,
  how: ObjectCopying,
): Promise<PasteResult> {
  const refused = (reason: PasteRefusal): PasteResult => {
    debugLog(`[pdf] objects-paste-refused reason=${reason}`);
    return { ok: false, reason };
  };
  const keys = new Set(
    clip.objects.flatMap((object) => (object.kind === 'picture' ? [object.picture.key] : [])),
  );
  const pictures = await keepPictures(keys, clip.pictures, target);
  if (!pictures.ok) return refused(pictures.reason);
  const objects = clip.objects.filter(
    (object) => object.kind !== 'picture' || pictures.kept.has(object.picture.key),
  );
  if (objects.length === 0) return refused('pictures');
  const [landing, read] = await Promise.all([
    pageLanding(target.engine, target.pages, page),
    target.engine.pageObjects(page),
  ]);
  if (!landing || !read) return refused('failed');
  const { box, down } = landing;
  const ranks = orderedObjects(target.edits, {
    page,
    names: read.objects.map(({ name }) => name),
    count: read.count,
  }).map(({ own, order }) => order ?? own);
  const top = Math.max(read.count - 1, ...ranks) + 1;
  const landed = ObjectClipboard.landed(objects, steps, down, box).map((object, at) => ({
    ...object,
    order: top + at,
  }));
  const added = target.edits.addCopies(page, landed, how);
  return added ? { ok: true, count: added.length } : refused('failed');
}
