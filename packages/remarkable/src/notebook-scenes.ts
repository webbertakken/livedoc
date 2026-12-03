// A notebook's pages as board scenes, one per tab (docs/specs/020-import-export/remarkable-import.md "Documents"): a
// page that cannot be read is a named refusal beside the others, and a notebook with no pages is one empty page. The
// editor and the CLI land these the same way.
import type { BoardScene } from '@livedoc/board-scene';
import { pageScene } from './mapping';
import type { RmNotebook } from './notebook';
import { RM_REJECTION_COPY, type RmPageRejection } from './rejections';

export type RmPageScene =
  | {
      readonly pageId: string;
      readonly number: number;
      readonly ok: true;
      readonly scene: BoardScene;
    }
  | {
      readonly pageId: string;
      readonly number: number;
      readonly ok: false;
      readonly rejection: RmPageRejection;
      readonly message: string;
    };

/** The page id an empty notebook's one tab stands for. */
export const BLANK_PAGE_ID = 'blank';

const EMPTY = {
  lines: [],
  layers: { withLines: 0, hidden: 0 },
  unknownBlocks: 0,
  unreadableBlocks: 0,
  glyphs: 0,
};

export function notebookScenes(notebook: RmNotebook): RmPageScene[] {
  if (notebook.pages.length === 0)
    return [{ pageId: BLANK_PAGE_ID, number: 1, ok: true, scene: pageScene(EMPTY, 1) }];
  return notebook.pages.map(({ id, number, read }) =>
    read.ok
      ? { pageId: id, number, ok: true, scene: pageScene(read.page, number) }
      : {
          pageId: id,
          number,
          ok: false,
          rejection: read.rejection,
          message: RM_REJECTION_COPY[read.rejection],
        },
  );
}
