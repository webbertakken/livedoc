// Document SVG snapshot render-cache (docs/specs/006-document/document-snapshots.md). One cached SVG per
// document, stored in R2 (key `thumb/<documentId>`), refreshed lazily on
// read: if the cache is fresh (rendered at or after the document's last
// save) we stream the stored bytes; otherwise we render the first tab
// with the shared DOM-free renderer, write it back, and stamp it fresh.
//
// Two delivery paths share this one artifact (the whole point of the
// design): the owner-authed Explorer thumbnail (GET
// /api/documents/:id/thumbnail) and the public, share-code-scoped live
// image (GET /api/share/:code/image.svg). Rendering on read — rather
// than on every save — means a document nobody looks at never costs a
// render, and every write path (editor, collaborators, MCP, API token)
// invalidates the snapshot uniformly because they all bump saved_at.

import { customThemeDefinition } from '@livedoc/api-schema';
import {
  builtInThemeSource,
  DEFAULT_SCHEME_ID,
  drawnCount,
  formLook,
  migrateStoredTab,
  resolveFontStack,
  tabAsSeen,
  tabKindOf,
  textDocumentFormatOf,
  type Appearance,
  type Tab,
  type ThemeDefinition,
} from '@livedoc/document';
import { readForm } from '@livedoc/forms';
import { formArt } from '@livedoc/plan-art';
import { TextDocumentState, textDocumentPageSvg } from '@livedoc/text-documents';
import { readLiveTabState } from './live-tabs/live-tab-store';
import { pdfBrowserThumbnailSvg } from './pdf-documents/pdf-browser-thumbnail';
import { TEXT_DOCUMENT_LIVE_TAB } from './text-documents/text-document-live-tab';
import { cardSourceOf, itemIdsShownOnTab, typesOf, type Item } from '@livedoc/items';
import { renderModelsForTab, SERVER_READS_MAX, sheetFramesOf } from '@livedoc/sheets';
// Static-import icon resolver (bundle size is fine in a Worker) so icon
// elements render their real glyph in the snapshot / live image instead of
// the renderer's box-with-label fallback.
import { resolveIconExportArt, resolveStickerArt } from '@livedoc/icons/resolve';
import {
  getCustomTheme,
  getDocumentItemTypes,
  getTab,
  getTabBody,
  getThumbRenderedAt,
  markThumbRendered,
  pictureVersions,
  stampTabElementCount,
  thumbnailKey,
  type StoredTabBody,
  listItems,
  listSheets,
} from './db';
import { loadEmbeddedImages } from './embedded-images';
import { spreadsheetSnapshotSvg } from './spreadsheet-image';
import { drawOnServer, writeOnServer, type Picture } from './drawings/draw-on-server';
import { keptPicture } from './drawings/kept-pictures';
import { svgOrNotice } from './drawings/too-large-notice';
import type { DocumentDTO, DocumentEnv } from './types';

// Content type for the cached SVG snapshot. Local to this module — the
// HTTP responses set their own header (responses.ts); this only stamps
// the R2 object's metadata on write.
const THUMBNAIL_CONTENT_TYPE = 'image/svg+xml; charset=utf-8';

// The document fields a snapshot needs. `thumbRenderedAt` is optional: a
// caller that already read it alongside the document row (the Explorer
// thumbnail route, via getDocumentThumbMeta) passes it and saves a query;
// one that didn't leaves it out and it is read here.
// `itemTypes` likewise: a caller that read them passes them; one that did not (the Explorer thumbnail route, whose
// one read leaves the catalogue out) leaves them out, and they are read only when a render draws cards. Never
// defaulted to none: a board then takes no type and draws no card.
export type ThumbnailSubject = Pick<DocumentDTO, 'id' | 'name' | 'savedAt'> & {
  itemTypes?: DocumentDTO['itemTypes'];
  thumbRenderedAt?: number | null;
};

// `defer` hands the cache write (R2 put + freshness stamp) to the
// request's waitUntil, so a stale snapshot's response goes out as soon as
// it is rendered instead of after two more round trips. Without it the
// write is awaited inline, as before.
//
// `appearance` is the viewer's (docs/specs/006-document/document-snapshots.md "In the viewer's half"): the snapshot is
// drawn as a person in that appearance sees the tab and cached per half. Absent, it is drawn as stored (the share
// image and the share card, which have no viewer).
export type ThumbnailOptions = {
  defer?: (write: Promise<unknown>) => void;
  appearance?: Appearance;
};

// The custom metadata a half's snapshot carries: the document's saved_at it was drawn from. A half has no
// freshness column of its own (thumb_rendered_at stamps the stored snapshot), so its object says when it is from.
const SNAPSHOT_SAVED_AT = 'savedAt';

// Resolve a document's cached SVG snapshot, rendering + caching it first
// if stale. Returns null — caller should 404 / fall back to an icon —
// when there's nothing to show: no R2 binding (self-host without
// storage), no tab, or an empty / unparseable first tab.
export async function getDocumentThumbnailSvg(
  env: DocumentEnv,
  liveDoc: ThumbnailSubject,
  opts: ThumbnailOptions = {},
): Promise<string | null> {
  // No object store: nothing to cache into or read from. The endpoints
  // 404 and the Explorer row keeps its generic icon, same graceful
  // degradation as the image gallery (docs/specs/009-elements/images.md) on a binding-less deploy.
  if (!env.IMAGES) return null;
  if (opts.appearance) return getHalfSnapshotSvg(env, env.IMAGES, liveDoc, opts.appearance, opts);
  const key = thumbnailKey(liveDoc.id);

  // Fresh = rendered at or after the last save. saved_at is bumped by
  // every tab write, so any content change makes the snapshot stale.
  const renderedAt =
    liveDoc.thumbRenderedAt !== undefined
      ? liveDoc.thumbRenderedAt
      : await getThumbRenderedAt(env, liveDoc.id);
  if (renderedAt !== null && renderedAt >= liveDoc.savedAt) {
    const cached = await env.IMAGES.get(key);
    // A present object is the happy path. A miss here means the object
    // was evicted / never written despite the freshness stamp, so we
    // fall through and re-render rather than 404 a document that has
    // content.
    if (cached) return await cached.text();
  }

  const svg = await renderTabBodyToSvg(env, liveDoc, await getTabBody(env, liveDoc.id), opts);
  if (svg == null) return null;

  // Best effort: a write failure (R2 hiccup) must not fail the read —
  // we still return the freshly rendered SVG, just without caching it,
  // so the next read renders again. Only stamp the row as fresh once the
  // object is actually in R2, or a later read would trust a stale/absent
  // object and skip the re-render. The stamp is the save the render was drawn
  // from, never the clock: a save landing while it drew stays newer than it.
  const images = env.IMAGES;
  const write = (async () => {
    try {
      await images.put(key, svg, { httpMetadata: { contentType: THUMBNAIL_CONTENT_TYPE } });
      await markThumbRendered(env, liveDoc.id, liveDoc.savedAt);
    } catch (error) {
      // The SVG is still returned to the caller below; the next read draws again.
      console.warn('[thumbnail] cache write failed', {
        documentId: liveDoc.id,
        error: String(error),
      });
    }
  })();
  if (opts.defer) opts.defer(write);
  else await write;
  return svg;
}

// The first-tab snapshot in one appearance's half, for the Explorer (docs/specs/006-document/document-snapshots.md
// "In the viewer's half"): fresh when its object was drawn from the document's current save, else drawn again and
// written back, best effort, as the stored snapshot is.
async function getHalfSnapshotSvg(
  env: DocumentEnv,
  images: R2Bucket,
  liveDoc: ThumbnailSubject,
  appearance: Appearance,
  opts: ThumbnailOptions,
): Promise<string | null> {
  const key = thumbnailKey(liveDoc.id, appearance);
  const cached = await images.get(key);
  if (cached && Number(cached.customMetadata?.[SNAPSHOT_SAVED_AT]) >= liveDoc.savedAt) {
    return await cached.text();
  }
  const svg = await renderTabBodyToSvg(env, liveDoc, await getTabBody(env, liveDoc.id), opts);
  if (svg == null) return null;
  const write = images
    .put(key, svg, {
      httpMetadata: { contentType: THUMBNAIL_CONTENT_TYPE },
      customMetadata: { [SNAPSHOT_SAVED_AT]: String(liveDoc.savedAt) },
    })
    .catch((error: unknown) => {
      // The drawing is still returned; the next read draws it again.
      console.warn('[thumbnail] half write failed', {
        documentId: liveDoc.id,
        appearance,
        error: String(error),
      });
    });
  if (opts.defer) opts.defer(write);
  else await write;
  return svg;
}

// Live image for a SPECIFIC tab (docs/specs/013-workspace/live-image-share.md's per-tab picker, now surfaced
// in the Share dialog). Kept with the drawn pictures (drawings/kept-pictures.ts), not in the R2 snapshot
// cache: `thumb/<documentId>` is the first-tab artifact shared with the Explorer thumbnail
// (docs/specs/006-document/document-snapshots.md) and carries a single per-document freshness stamp, so it has
// no room for a second tab. Returns null (caller 404s) when there's no object
// store, the tab isn't in the document, or the tab is empty / unparseable.
export async function getDocumentTabImageSvg(
  env: DocumentEnv,
  liveDoc: ThumbnailSubject,
  tabId: string,
  opts: ThumbnailOptions = {},
): Promise<string | null> {
  // Gate on the same optional R2 binding as the cached path, so the
  // whole live-image feature is uniformly off on a binding-less deploy.
  if (!env.IMAGES) return null;
  // A named tab's picture is what a link confined to it gets: its card functions read only the cards it shows.
  const version = await pictureVersions(env, liveDoc.id, tabId);
  if (!version) return null;
  const key = {
    documentId: liveDoc.id,
    tabId,
    of: `image/${opts.appearance ?? 'stored'}`,
    version: version.document,
  };
  const picture = await keptPicture(
    key,
    async () => {
      const body = await getTabBody(env, liveDoc.id, tabId);
      const svg = await renderTabBodyToSvg(env, liveDoc, body, opts, true);
      return { picture: svg === null ? null : { type: 'svg', body: svg }, keep: true };
    },
    opts.defer,
  );
  return picture && svgOrNotice(picture, opts.appearance);
}

// One tab drawn by the shared renderer, for `GET .../tabs/:tabId/render.svg` (docs/specs/015-api/api.md): the
// CLI's pull --svg and tab render, and any script. Unlike a snapshot it draws an empty tab too, and with no image
// store its images keep their placeholders. Null when the tab is not in the document or its body does not parse.
export async function drawTab(
  env: DocumentEnv,
  documentId: string,
  tabId: string,
): Promise<Picture | null> {
  let stored: Awaited<ReturnType<typeof getTab>>;
  try {
    stored = await getTab(env, documentId, tabId);
  } catch (err) {
    console.warn('[render] tab unreadable', { documentId, tabId, error: String(err) });
    return null;
  }
  if (!stored) return null;
  const tab = migrateStoredTab({ ...stored, elements: stored.elements ?? [] });
  const images = await loadEmbeddedImages(env, documentId, tab);
  return drawOnServer(tab, {
    resolveImageHref: (id) => images.get(id),
    resolveIconArt: resolveIconExportArt,
    resolveStickerArt,
  });
}

// The lazy backfill of tabs.element_count (migration 0059): a tab stored before the count existed gets it
// from the parse a render does anyway, so the lists know an old empty document after one ask. Best effort:
// a failed stamp leaves the count unknown, which only means the row asks again.
function stampUnknownCount(
  env: DocumentEnv,
  body: StoredTabBody,
  count: number,
  opts: ThumbnailOptions,
): Promise<void> | undefined {
  if (body.elementCount !== null) return undefined;
  const stamp = stampTabElementCount(env, body.id, count).catch((error: unknown) => {
    console.warn('[thumbnail] count stamp failed', { tabId: body.id, error: String(error) });
  });
  if (opts.defer) {
    opts.defer(stamp);
    return undefined;
  }
  return stamp;
}

// Turn a stored tab body into an SVG, shared by the first-tab snapshot and
// the per-tab live image. A Form tab draws its form. Null when the body is
// absent, unparseable, or has nothing to draw (an empty canvas has no
// meaningful thumbnail; the row shows its icon instead).
async function renderTabBodyToSvg(
  env: DocumentEnv,
  liveDoc: ThumbnailSubject,
  body: StoredTabBody | null,
  opts: ThumbnailOptions = {},
  // Card functions read only the items this tab shows (docs/specs/029-sheets/sheet.md "Exports and images").
  scoped = false,
): Promise<string | null> {
  if (!body) return null;
  let parsed: Partial<Tab>;
  try {
    parsed = JSON.parse(body.data) as Partial<Tab>;
  } catch {
    return null;
  }
  // A spreadsheet's sheet is its cells, drawn as its sheet is for an image (docs/specs/006-document/
  // document-snapshots.md "Spreadsheets"); a Plan Sheet tab (no workbook) is drawn from its elements below.
  if (tabKindOf(parsed) === 'sheet') {
    const sheet = await spreadsheetSnapshotSvg(env, liveDoc.id, body.id);
    if (sheet !== null) return sheet;
  }
  if (!Array.isArray(parsed.elements)) return null;
  await stampUnknownCount(env, body, drawnCount(parsed), opts);
  // A Form tab is its form as respondents see it on its tab's look (docs/specs/030-forms/forms.md "Look"), the picture
  // the MCP preview draws: the form is not an element, so the canvas under it has nothing to show.
  // A text document draws its first page from its live state (docs/specs/034-text-documents/
  // live-editing-and-storage.md "Thumbnails"); its tab body holds no elements.
  if (tabKindOf(parsed) === 'text-document') {
    const state = await readLiveTabState(env, TEXT_DOCUMENT_LIVE_TAB, body.id);
    const document = TextDocumentState.document(
      TextDocumentState.loadStanding([state]),
      textDocumentFormatOf(parsed),
    );
    const page = writeOnServer(body.id, () => textDocumentPageSvg(document));
    return page && svgOrNotice(page, opts.appearance);
  }
  // A PDF document is the picture a browser sent of its first page (docs/specs/035-pdf-documents/
  // live-editing-and-storage.md "A browser's thumbnail"): no engine reads a PDF here.
  if (tabKindOf(parsed) === 'pdf')
    return env.IMAGES ? pdfBrowserThumbnailSvg(env.IMAGES, liveDoc.id, body.id) : null;
  const form = tabKindOf(parsed) === 'form' ? readForm(parsed.form) : null;
  if (form) {
    const look = formLook(parsed);
    const picture = writeOnServer(
      body.id,
      () => formArt(form, look, resolveFontStack(look.font), opts.appearance).svg,
    );
    return picture && svgOrNotice(picture, opts.appearance);
  }
  if (parsed.elements.length === 0) return null;
  // `tabs.data` is the tab body minus id + name (see db/tabs.ts
  // upsertTab); re-attach them so the value is a complete Tab. The
  // renderer only reads `elements` + `backgroundColor`, both already in
  // the parsed body.
  // Migrated like every other stored-tab read (docs/specs/011-theme/retired-schemes.md).
  const stored = migrateStoredTab({ id: liveDoc.id, name: liveDoc.name, ...parsed } as Tab);
  // In the viewer's half when there is one (docs/specs/006-document/document-snapshots.md "In the viewer's half"):
  // its theme's colours in that half, as the canvas draws them for them.
  const tab = opts.appearance
    ? tabAsSeen(stored, opts.appearance, await themeSourceOf(env, stored.theme))
    : stored;
  // Inline referenced image bitmaps (read from R2) so the preview / live
  // image renders the actual photos, matching the in-app PNG/SVG export.
  const images = await loadEmbeddedImages(env, liveDoc.id, tab);
  // A Plan board or card draws its document's items (docs/specs/026-plan/plan-board.md).
  const plan = tab.elements.some(
    (el) => el.type === 'shape' && (el.shape === 'plan-board' || el.shape === 'plan-card'),
  );
  // A Sheet draws its window of cells (docs/specs/029-sheets/sheet.md "Exports and images"); card functions in
  // its formulas read the items too.
  const frames = sheetFramesOf(tab.elements);
  const sheetJson = frames.length
    ? await listSheets(env, liveDoc.id, {
        ids: [...new Set(frames.map((f) => f.sheetId))].slice(0, 50),
      })
    : [];
  const sheetCards = sheetJson.some((s) =>
    s.cells.some((c) => c.i && 'f' in c.i && c.i.f.t.includes('CARD')),
  );
  const [items, catalogue] =
    plan || sheetCards
      ? await Promise.all([
          listItems(env, liveDoc.id).then((all) => new Map(all.map((i) => [i.id, i]))),
          liveDoc.itemTypes !== undefined
            ? liveDoc.itemTypes
            : getDocumentItemTypes(env, liveDoc.id),
        ])
      : [undefined, null];
  const cardItems = (all: Map<string, Item>) => {
    if (!scoped) return all.values();
    const shown = itemIdsShownOnTab(tab.elements, all.values());
    return [...all.values()].filter((item) => shown.has(item.id));
  };
  const sheets = frames.length
    ? renderModelsForTab(sheetJson, frames, {
        readsInAll: SERVER_READS_MAX,
        cards: sheetCards && items ? cardSourceOf(cardItems(items), typesOf(catalogue)) : null,
        ...(tab.font ? { font: tab.font } : {}),
      })
    : undefined;
  const drawWith = {
    resolveImageHref: (id: string) => images.get(id),
    resolveIconArt: resolveIconExportArt,
    resolveStickerArt,
    items,
    sheets,
    // Custom types keep their colours (docs/specs/026-plan/item-types.md).
    itemTypes: plan ? typesOf(catalogue) : undefined,
  };
  return svgOrNotice(drawOnServer(tab, drawWith), opts.appearance);
}

// The tab's scheme as written, which its halves are drawn from: a built-in one (Default when it names none), else
// the custom theme it names (docs/specs/011-theme/custom-themes.md), read from its saved row. Undefined when the id
// names nothing (a deleted custom theme) or the read fails: the tab is then drawn as stored.
async function themeSourceOf(
  env: DocumentEnv,
  id: string | undefined,
): Promise<ThemeDefinition | undefined> {
  const builtIn = builtInThemeSource(id ?? DEFAULT_SCHEME_ID);
  if (builtIn || !id) return builtIn;
  try {
    const custom = await getCustomTheme(env, id);
    if (!custom) console.info('[thumbnail] theme not found', { themeId: id });
    return custom ? customThemeDefinition(custom) : undefined;
  } catch (error) {
    console.warn('[thumbnail] theme unreadable', { themeId: id, error: String(error) });
    return undefined;
  }
}
