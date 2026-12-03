// A notebook's pages landed, one tab each (docs/specs/020-import-export/remarkable-import.md "Documents", "The CLI
// door"): the one landing (@livedoc/board-scene) with the whiteboard profile at the origin, so the editor and the CLI
// make the same tabs. A page that cannot be read, or lands more than a tab holds, is a named refusal beside the others.
import type { Element } from '@livedoc/document';
import {
  landBoardScene,
  type BoardSceneLog,
  type BoardSceneTabPatch,
} from '@livedoc/board-scene/land';
import { addReports, EMPTY_REPORT, type BoardSceneReport } from '@livedoc/board-scene/report';
import type { RmNotebook } from './notebook';
import { notebookScenes } from './notebook-scenes';
import type { RmPageRejection } from './rejections';

/** A page's tab, as the landing makes it: its name ("Page N"), its mode and paper, its elements. */
export type RmPageTab = BoardSceneTabPatch & { elements: Element[] };

export type RmLandedPage =
  | {
      readonly pageId: string;
      readonly number: number;
      readonly ok: true;
      readonly tab: RmPageTab;
      readonly report: BoardSceneReport;
    }
  | {
      readonly pageId: string;
      readonly number: number;
      readonly ok: false;
      readonly rejection: RmPageRejection | 'page-too-large';
      readonly message: string;
    };

/** One page refused, as the CLI's report lists it. */
export type RmPageError = { page: number; pageId: string; error: string; message: string };

/** What a notebook's landing did, summed over its pages. */
export type RmNotebookReport = BoardSceneReport & { pages: number; pageErrors: RmPageError[] };

const quiet: BoardSceneLog = () => {};

export function landNotebook(
  notebook: RmNotebook,
  o: { mintId: () => string; log?: BoardSceneLog },
): RmLandedPage[] {
  return notebookScenes(notebook).map((page): RmLandedPage => {
    if (!page.ok) return page;
    const landed = landBoardScene(page.scene, {
      profile: 'whiteboard',
      placement: { kind: 'origin' },
      mintId: o.mintId,
      log: o.log ?? quiet,
    });
    if (!landed.ok)
      return {
        pageId: page.pageId,
        number: page.number,
        ok: false,
        rejection: 'page-too-large',
        message: landed.message,
      };
    return {
      pageId: page.pageId,
      number: page.number,
      ok: true,
      tab: { ...landed.tabPatch, elements: landed.elements },
      report: landed.report,
    };
  });
}

export function notebookReport(pages: readonly RmLandedPage[]): RmNotebookReport {
  let sum = EMPTY_REPORT;
  const pageErrors: RmPageError[] = [];
  for (const page of pages) {
    if (page.ok) sum = addReports(sum, page.report);
    else
      pageErrors.push({
        page: page.number,
        pageId: page.pageId,
        error: page.rejection,
        message: page.message,
      });
  }
  return { pages: pages.length, ...sum, pageErrors };
}
