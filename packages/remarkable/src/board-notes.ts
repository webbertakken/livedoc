// Notes written on a sent board's PDF (docs/specs/020-import-export/remarkable-import.md "Notes on a board"): the
// notebook's page that shows the PDF's page, framed onto the canvas rectangle the PDF's key names, landed by the one
// landing as a layer's elements. Pages added on the tablet are left out and counted.
import type { Element } from '@livedoc/document';
import { landBoardScene, type BoardSceneLog } from '@livedoc/board-scene/land';
import type { BoardSceneReport } from '@livedoc/board-scene/report';
import { SENT_PAGE_UNITS, type BoardKey } from './board-key';
import { pageScene, RM_NOTE } from './mapping';
import type { RmNotebook } from './notebook';
import { RM_REJECTION_COPY, type RmPageRejection } from './rejections';

/** The layer a board's notes land on (R10). */
export const RM_NOTES_LAYER = 'reMarkable notes';

/** The notes layer's name: "reMarkable notes", or under `--as-new` the first "reMarkable notes N" free from 2 (R34). */
export function notesLayerName(names: readonly string[], asNew: boolean): string {
  if (!asNew) return RM_NOTES_LAYER;
  const taken = new Set(names);
  let n = 2;
  while (taken.has(`${RM_NOTES_LAYER} ${n}`)) n += 1;
  return `${RM_NOTES_LAYER} ${n}`;
}

export type RmBoardNotes =
  | {
      readonly ok: true;
      /** The board page's id, the one the answer's tab row names. */
      readonly pageId: string;
      readonly elements: Element[];
      readonly report: BoardSceneReport;
    }
  | {
      readonly ok: false;
      readonly rejection: 'zip-damaged' | RmPageRejection | 'page-too-large';
      readonly message: string;
    };

const quiet: BoardSceneLog = () => {};

/** The notes on the board page, framed onto `key.rect`; a page that cannot land is refused by name. */
export function landBoardNotes(
  notebook: RmNotebook,
  key: BoardKey,
  o: { mintId: () => string; log?: BoardSceneLog },
): RmBoardNotes {
  const board = notebook.pages.find((p) => p.pdfPage === 0);
  if (!board)
    return { ok: false, rejection: 'zip-damaged', message: RM_REJECTION_COPY['zip-damaged'] };
  if (!board.read.ok)
    return {
      ok: false,
      rejection: board.read.rejection,
      message: RM_REJECTION_COPY[board.read.rejection],
    };
  const { x, y, width } = key.rect;
  const pageWidth = SENT_PAGE_UNITS.width;
  const scene = pageScene(board.read.page, 1, { x, y, scale: width / pageWidth, pageWidth });
  const added = notebook.pages.filter((p) => p.pdfPage === undefined).length;
  const landed = landBoardScene(
    added > 0
      ? {
          ...scene,
          notes: [...scene.notes, { rule: RM_NOTE.addedPages, count: added, kind: 'skipped' }],
        }
      : scene,
    { profile: 'whiteboard', placement: { kind: 'origin' }, mintId: o.mintId, log: o.log ?? quiet },
  );
  if (!landed.ok) return { ok: false, rejection: 'page-too-large', message: landed.message };
  return { ok: true, pageId: board.id, elements: landed.elements, report: landed.report };
}
