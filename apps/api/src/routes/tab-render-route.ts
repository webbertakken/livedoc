// GET /api/documents/:id/tabs/:tabId/render.svg (docs/specs/015-api/api.md): one tab drawn by the shared renderer,
// read-gated like the tab itself. The CLI's `pull --svg` and `tab render` read it, so every front door draws alike.
// A spreadsheet's sheet tab draws its sheet and charts, all of them or `range` (docs/specs/029-sheets/sheet-store.md
// "Agents in a spreadsheet", Previews).

import { DRAWING_TOO_LARGE_MESSAGE } from '@livedoc/document';
import { parseRangeText } from '@livedoc/sheets';
import { getDocumentMeta, pictureVersions } from '../db';
import { keptPicture } from '../drawings/kept-pictures';
import { json, notFound, svgImage } from '../responses';
import { drawSpreadsheetForAsker } from '../spreadsheet-image';
import { drawTab } from '../thumbnail';
import {
  deniedOnTab,
  gateRead,
  missingDocument,
  tabScopeOf,
  type DocumentRouteContext,
} from './context';

// Whether this reader may see it is asked every time, so no browser and no proxy keeps it. The Worker does
// (drawings/kept-pictures.ts), so a tab is drawn once for each change.
const NO_STORE = 'no-store';

// 413 for a tab that holds more than the server draws (docs/specs/006-document/document-snapshots.md "A drawing has an
// end"), in words for whoever reads it: a person at the CLI, or an agent.
const tooLarge = () =>
  json({ error: 'drawing_too_large', message: DRAWING_TOO_LARGE_MESSAGE }, { status: 413 });

const badRange = (message: string) => {
  console.info('[render] range refused', { message });
  return json({ error: 'invalid_value', message }, { status: 400 });
};

export async function handleTabRender(ctx: DocumentRouteContext): Promise<Response | null> {
  const { segments, request } = ctx;
  if (segments.length !== 6 || segments[3] !== 'tabs' || segments[5] !== 'render.svg') return null;
  if (request.method !== 'GET') return null;
  const documentId = segments[2]!;
  const tabId = segments[4]!;
  const doc = await getDocumentMeta(ctx.env, documentId);
  if (!doc) return missingDocument(ctx, documentId);
  if (!(await gateRead(ctx, documentId, doc.ownerId, doc.teamId, tabId)))
    return deniedOnTab(ctx, doc);
  const asked = ctx.url.searchParams.get('range');
  const range = asked === null ? undefined : parseRangeText(asked);
  if (range === null) return badRange('range takes an A1 cell or range');
  const version = await pictureVersions(ctx.env, documentId, tabId);
  if (!version) return notFound();
  const scope = await tabScopeOf(ctx, doc);
  let spreadsheet = true;
  const picture = await keptPicture(
    {
      documentId,
      tabId,
      // A reader held to one tab sees that tab's sheet without the others its formulas read.
      of: `render/${scope === null ? 'whole' : 'tab'}/${range ? Object.values(range).join('-') : 'all'}`,
      version: version.tab,
    },
    async () => {
      const sheet = await drawSpreadsheetForAsker(ctx, documentId, tabId, {
        ...(range ? { range } : {}),
        scope,
      });
      if (sheet) return sheet;
      spreadsheet = false;
      // Not the picture that was asked for, so it is no answer to the next reader who asks for a range.
      return range
        ? { picture: null, keep: false }
        : { picture: await drawTab(ctx.env, documentId, tabId), keep: true };
    },
    ctx.waitUntil,
  );
  if (range && !spreadsheet) return badRange('range takes a spreadsheet’s sheet tab');
  if (picture === null) return notFound();
  if (picture.type !== 'svg') return tooLarge();
  console.info('[render] tab', {
    documentId,
    tabId,
    bytes: picture.body.length,
    agent: ctx.token !== null,
    range: range !== undefined,
  });
  return svgImage(picture.body, NO_STORE);
}
