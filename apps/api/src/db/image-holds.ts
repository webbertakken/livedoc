// What a document holds of the image store (docs/specs/009-elements/images.md "What holds an image"), in its room: the
// images it SHOWS (`placed_images`, which decide who may fetch one: image-refs.ts), and those only something it can
// still bring back shows: a text document's versions, a spreadsheet's history, a sheet whose tab was deleted and is
// kept for a while, a tab as a migration's way back keeps it. The outbox pushes both to D1's `document_images`, whose
// every row keeps the image from the sweep.
import { imageRefIdsFromData, isGalleryImageId } from '../image-refs/extract';
import { versionHolds, versionsTold } from '../live-versions/version-holds';
import { TEXT_DOCUMENT_VERSION_HOLDS } from '../text-documents/text-document-versions';
import type { DocumentEnv } from '../types';
import { HELD_A_PICTURE, LAID_A_PICTURE } from './holds-schema';
import { documentImageIds, documentPlacesImage } from './image-refs';

async function versionedTextTabs(env: DocumentEnv, documentId: string): Promise<string[]> {
  const { results } = await env.DOCUMENT_DB.prepare(
    `SELECT dt.tab_id FROM document_tabs dt
      WHERE dt.document_id = ? AND EXISTS (SELECT 1 FROM text_document_versions v WHERE v.tab_id = dt.tab_id)`,
  )
    .bind(documentId)
    .all<{ tab_id: string }>();
  return results.map((r) => r.tab_id);
}

/** The images a spreadsheet's history shows, and the stored sheets whose tab was deleted (a restore brings them back). */
async function sheetHistoryImageIds(env: DocumentEnv, documentId: string): Promise<string[]> {
  const db = env.DOCUMENT_DB;
  const read = await db.batch<{ image_id: unknown }>([
    db
      .prepare(
        `SELECT DISTINCT input ->> '$.img.id' AS image_id FROM sheet_history_cells
          WHERE document_id = ? AND ${HELD_A_PICTURE()} AND json_valid(input)`,
      )
      .bind(documentId),
    db
      .prepare(
        `SELECT DISTINCT o.value ->> 'imageId' AS image_id
           FROM sheet_history_sheets h,
                json_each(CASE WHEN json_valid(h.layout) THEN h.layout ELSE '{}' END, '$.objects') o
          WHERE h.document_id = ? AND ${LAID_A_PICTURE('h.')} AND o.value ->> 'kind' = 'image'`,
      )
      .bind(documentId),
    db
      .prepare(
        `SELECT image_id FROM sheet_image_refs WHERE document_id = ?1
         UNION SELECT image_id FROM sheet_cell_image_refs WHERE document_id = ?1`,
      )
      .bind(documentId),
  ]);
  return read.flatMap(({ results }) => results.map((row) => row.image_id)).filter(isGalleryImageId);
}

/** The images the tabs a migration put aside place, while it can still put them back. */
async function putAsideImageIds(env: DocumentEnv, documentId: string): Promise<string[]> {
  const { results } = await env.DOCUMENT_DB.prepare(
    'SELECT data FROM pages_migration_backup WHERE document_id = ?',
  )
    .bind(documentId)
    .all<{ data: string }>();
  return results.flatMap(({ data }) => imageRefIdsFromData(data));
}

export type HeldImages = {
  /** Every image the document holds, each once, and whether it shows it now. */
  readonly images: readonly { readonly id: string; readonly shown: boolean }[];
  /** Whether everything it holds could be read: when not, `images` may lack some. */
  readonly whole: boolean;
};

/** Everything the document holds of the image store, its versions read first where one does not say yet. */
export async function documentHeldImages(
  env: DocumentEnv,
  documentId: string,
): Promise<HeldImages> {
  let whole = true;
  const held = new Set<string>();
  for (const tabId of await versionedTextTabs(env, documentId)) {
    if (!(await versionsTold(env, TEXT_DOCUMENT_VERSION_HOLDS, tabId))) whole = false;
    for (const id of await versionHolds(env, TEXT_DOCUMENT_VERSION_HOLDS.tables, tabId))
      held.add(id);
  }
  for (const id of await sheetHistoryImageIds(env, documentId)) held.add(id);
  for (const id of await putAsideImageIds(env, documentId)) held.add(id);
  const shown = new Set(await documentImageIds(env, documentId));
  return {
    images: [...new Set([...shown, ...held])]
      .filter(isGalleryImageId)
      .sort()
      .map((id) => ({ id, shown: shown.has(id) })),
    whole,
  };
}

/** Who asks for an image: on one tab for a tab-scoped reader; `versions` when they may read the document's versions. */
export type ImageReader = { readonly onlyTabId: string | null; readonly versions: boolean };

// What the versions a reader may read show. A text document's are its tab's; a spreadsheet's are the whole document's,
// never a tab-scoped reader's (sheet-store.md "The history's api").
async function versionImageIds(
  env: DocumentEnv,
  documentId: string,
  onlyTabId: string | null,
): Promise<Set<string>> {
  const shown = new Set(onlyTabId === null ? await sheetHistoryImageIds(env, documentId) : []);
  for (const tabId of await versionedTextTabs(env, documentId)) {
    if (onlyTabId !== null && tabId !== onlyTabId) continue;
    await versionsTold(env, TEXT_DOCUMENT_VERSION_HOLDS, tabId);
    for (const id of await versionHolds(env, TEXT_DOCUMENT_VERSION_HOLDS.tables, tabId))
      shown.add(id);
  }
  return shown;
}

/**
 * Of `imageIds`, those the reader sees in the document: what it shows now, and, for a reader of its versions, what one
 * of them shows. For anyone else a picture taken out is gone.
 */
export async function readableImages(
  env: DocumentEnv,
  documentId: string,
  imageIds: readonly string[],
  { onlyTabId, versions }: ImageReader,
): Promise<string[]> {
  const readable: string[] = [];
  let inVersions: Set<string> | null = null;
  for (const id of imageIds) {
    if (await documentPlacesImage(env, documentId, id, onlyTabId)) readable.push(id);
    else if (versions) {
      inVersions ??= await versionImageIds(env, documentId, onlyTabId);
      if (inVersions.has(id)) readable.push(id);
    }
  }
  return readable;
}
