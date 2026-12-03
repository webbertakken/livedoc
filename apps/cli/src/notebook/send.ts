// `notebook send` (docs/specs/020-import-export/remarkable-import.md "Notes on a board", "What the CLI prints"): one
// tab written as a one-page PDF for the tablet, drawn without a DOM: the api's SVG of the tab set on the tablet's page,
// rasterised by resvg and written by the repository's one PDF writer, the board named in its document information so
// the notes written on it import back onto this tab.
import { posix } from 'node:path';
import {
  tabOf,
  tabPath,
  VerbRefusal,
  type NotebookSendAnswer,
  type VerbContext,
} from '@livedoc/agent-verbs';
import { tabKindOf, type TabKind } from '@livedoc/document';
import { rgbOverWhite, writePicturePages } from '@livedoc/pdf-documents/pictures';
import {
  boardKeyText,
  LIVEDOC_BOARD_KEY,
  SENT_PAGE_POINTS,
  sentBoardRect,
} from '@livedoc/remarkable';
import type { CliIo } from '../io';
import { pixelsOf } from '../render/png';
import { drawingRect, pageSvg } from './send-page';

export type NotebookSendInput = { doc: string; tab?: string; to: string };

/** The kinds of tab with a canvas to write on (R31). */
const DRAWABLE: ReadonlySet<TabKind> = new Set(['diagram', 'event-storming']);

export async function notebookSend(
  io: CliIo,
  ctx: VerbContext,
  input: NotebookSendInput,
): Promise<NotebookSendAnswer> {
  const { document, tab } = await tabOf(ctx, input.doc, input.tab);
  const kind = tabKindOf(tab);
  if (!DRAWABLE.has(kind)) {
    ctx.log(`notebook send refused ${document.id} ${tab.id} kind ${kind}`);
    throw new VerbRefusal({
      status: 400,
      code: 'tab-not-drawable',
      message: `The tab "${tab.name}" has no canvas to send: it is a ${kind}.`,
      hint: 'send a board or diagram tab: livedoc tab ls <doc>',
    });
  }
  const { body } = await ctx.api.text(`${tabPath(document.id, tab.id)}/render.svg`);
  const drawing = drawingRect(body);
  if (!drawing)
    throw new VerbRefusal({
      status: 502,
      code: 'render-unreadable',
      message: `The api's drawing of "${tab.name}" has no size.`,
      hint: 'try again; LIVEDOC_DEBUG=1 shows what the api answered',
    });
  const rect = sentBoardRect(drawing);
  const { rgba, width, height } = await pixelsOf(io, pageSvg(body, drawing, rect));
  const key = boardKeyText({ v: 1, documentId: document.id, tabId: tab.id, rect });
  const written = await writePicturePages(
    [
      {
        width,
        height,
        rgb: rgbOverWhite(rgba),
        pageWidth: SENT_PAGE_POINTS.width,
        pageHeight: SENT_PAGE_POINTS.height,
      },
    ],
    { title: tab.name, info: { [LIVEDOC_BOARD_KEY]: key } },
  );
  if (!written.ok)
    throw new VerbRefusal({
      status: 500,
      code: 'pdf-unwritten',
      message: `The PDF could not be written: ${written.refusal}.`,
      hint: 'try again; LIVEDOC_DEBUG=1 shows the board it drew',
    });
  const file = posix.resolve(io.cwd, input.to);
  await io.files.writeBytes(file, written.bytes);
  const { x, y, width: w, height: h } = rect;
  ctx.log(
    `notebook send ${document.id} ${tab.id} rect ${x},${y},${w},${h} ${written.bytes.length}`,
  );
  return {
    documentId: document.id,
    tabId: tab.id,
    file,
    bytes: written.bytes.length,
    page: { ...SENT_PAGE_POINTS },
    rect,
  };
}
