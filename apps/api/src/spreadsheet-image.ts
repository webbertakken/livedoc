// A spreadsheet's sheet tab drawn (docs/specs/029-sheets/sheet-store.md "Agents in a spreadsheet", Previews): its sheet
// laid out as a Plan Sheet tab is for an image (@livedoc/plan-art spreadsheetSheetImage), from A1 or a range's
// top-left, its images and charts over its cells, by the shared renderer. `GET .../tabs/:tabId/render.svg` answers it, so the
// CLI's `tab render` and the MCP's previews draw a spreadsheet as they draw everything else.
import { resolveIconExportArt, resolveStickerArt } from '@livedoc/icons/resolve';
import { spreadsheetSheetImage } from '@livedoc/plan-art';
import {
  AGENT_LOCALE,
  CARDS_DENIED,
  SERVER_READS_MAX,
  SheetLimits,
  unavailableCards,
  Workbook,
  type GridRange,
  type WorkbookRecord,
} from '@livedoc/sheets';
import { readWorkbook } from './db/workbook';
import { drawOnServer } from './drawings/draw-on-server';
import type { Drawn } from './drawings/kept-pictures';
import { svgOrNotice } from './drawings/too-large-notice';
import { loadEmbeddedImages } from './embedded-images';
import { loadSpreadsheetSheets } from './routes/workbook-sheets-load';
import type { DocumentRouteContext } from './routes/context';
import { fillSpreadsheetCards } from './routes/spreadsheet-cards';
import type { DocumentEnv } from './types';

// How a drawing's card functions get their cards: read for one asker, or none for a picture every reader shares.
type FillCards = (wb: Workbook, record: WorkbookRecord) => Promise<void>;

// The picture, or null when the tab is no spreadsheet's sheet tab (drawn as any tab is). `scope` is the one tab a
// tab-scoped link reaches: the sheets it may not see are left out of the workbook, as the cells view leaves them. One
// whose functions read cards is drawn for its asker alone, whose access decides what they answer.
export async function drawSpreadsheetForAsker(
  ctx: DocumentRouteContext,
  documentId: string,
  tabId: string,
  opts: { range?: GridRange; scope: string | null },
): Promise<Drawn | null> {
  // Card functions read the cards' document with the asker's own access (plan-links.md "The `CARD` functions").
  return drawSpreadsheetTab(ctx.env, documentId, tabId, opts, (wb, record) =>
    fillSpreadsheetCards(wb, ctx, record),
  );
}

// A spreadsheet's first sheet as its Explorer snapshot and live image (docs/specs/006-document/document-snapshots.md
// "Spreadsheets"), or null when the document has no workbook (a Plan Sheet tab, drawn from its elements). The picture
// is cached once for every reader, so its card functions read no one's cards: they show as denied.
export async function spreadsheetSnapshotSvg(
  env: DocumentEnv,
  documentId: string,
  tabId: string,
): Promise<string | null> {
  const drawn = await drawSpreadsheetTab(env, documentId, tabId, { scope: null }, async (wb) => {
    if (wb.usesCards()) wb.setCards(unavailableCards(CARDS_DENIED));
  });
  return drawn?.picture ? svgOrNotice(drawn.picture) : null;
}

async function drawSpreadsheetTab(
  env: DocumentEnv,
  documentId: string,
  tabId: string,
  opts: { range?: GridRange; scope: string | null },
  fillCards: FillCards,
): Promise<Drawn | null> {
  const workbook = await readWorkbook(env, documentId);
  if (!workbook) return null;
  const sheets = (await loadSpreadsheetSheets(env, documentId)).filter(
    (s) => opts.scope === null || s.tabId === opts.scope,
  );
  const sheet = sheets.find((s) => s.tabId === tabId);
  if (!sheet) return null;
  const wb = new Workbook({
    readsInAll: SERVER_READS_MAX,
    sheets,
    locale: AGENT_LOCALE,
    limits: SheetLimits.of(true),
    iteration: workbook.settings.iterate,
    timeZone: workbook.settings.timeZone,
  });
  await fillCards(wb, workbook);
  const image = spreadsheetSheetImage(
    wb,
    sheet.id,
    { id: tabId, name: sheet.title },
    opts.range ? { range: opts.range } : {},
  )!;
  // Its images over cells inlined as any tab's are, for the images the document may serve (D627).
  const images = await loadEmbeddedImages(env, documentId, image.tab);
  const picture = drawOnServer(image.tab, {
    sheets: image.sheets,
    resolveImageHref: (id) => images.get(id),
    resolveIconArt: resolveIconExportArt,
    resolveStickerArt,
  });
  return { picture, keep: !wb.usesCards() };
}
