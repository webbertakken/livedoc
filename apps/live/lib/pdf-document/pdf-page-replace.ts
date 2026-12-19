// Pages replaced (docs/specs/035-pdf-documents/organising-pages.md "Deleting, extracting and replacing": Replace,
// "Errors"): each page given its new content, the other file's page or the picture, fitted to the page as it is shown,
// and what was on its old content taken away, as one change and one undo step, counted and logged. And From page
// checked against the file chosen: a page of it, leaving a page of it for each page replaced.
import {
  pageReplaceChanges,
  PdfChangeset,
  type PageContent,
  type PageName,
} from '@livedoc/pdf-documents';
import type * as Y from 'yjs';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { PDF_LOCAL_ORIGIN, type PdfUndo } from './pdf-undo';

/** What Replace pages says `(default)` (organising-pages.md "Deleting, extracting and replacing", "Errors"). */
export const PdfPageReplaceCopy = {
  title: (count: number, first: number) =>
    count === 1 ? `Replace page ${first + 1}` : `Replace ${count} pages`,
  with: 'With',
  pdf: 'Pages of a PDF',
  picture: 'A picture',
  fromPage: 'From page',
  chooseDocument: 'Choose a LiveDoc document…',
  nothingToUse: 'Nothing in this document can be used.',
  locked: 'Protected. Enter its password to use it.',
  limited:
    'This PDF asks not to have its pages organised. Enter its permissions password to use it.',
  choosePicture: 'Choose a picture…',
  chooseAnotherPicture: 'Choose another picture…',
  dropPicture: 'Or drop a picture here.',
  pictureRow: (name: string, width: number, height: number) =>
    `${name}, ${width.toLocaleString('en-GB')} × ${height.toLocaleString('en-GB')} pixels`,
  pictureLarger: 'This picture is too large to use as it is.',
  scaleDown: 'Scale down',
  action: 'Replace',
  busy: 'Replacing…',
  takes: (pages: readonly number[], name: string, from: number) => {
    const last = from + pages.length - 1;
    const first = pages[0]! + 1;
    const theirs = pages.length === 1 ? `page ${from}` : `pages ${from} to ${last}`;
    if (pages.length === 1) return `Page ${first} takes ${name}'s ${theirs}.`;
    const ours = pages.every((page, at) => at === 0 || page === pages[at - 1]! + 1)
      ? `Pages ${first} to ${pages.at(-1)! + 1}`
      : `${pages.length} pages`;
    return `${ours} take ${name}'s ${theirs}.`;
  },
  notAPage: (name: string, pages: number) =>
    `From page is a page of ${name}, 1 to ${pages.toLocaleString('en-GB')}.`,
  tooFew: (name: string, from: number, left: number, wanted: number) =>
    `From page ${from}, ${name} has ${left === 1 ? '1 page' : `${left} pages`} for ${wanted === 1 ? '1 page' : `${wanted} pages`}. Choose an earlier page.`,
  replaced: (count: number, first: number) =>
    count === 1 ? `Page ${first + 1} replaced.` : `${count} pages replaced.`,
} as const;

/**
 * The page of the file From page names, from 1; or what is said where it is no page of it, or leaves too few of its
 * pages for the `wanted` pages replaced, and why, as `replace-refused` logs it.
 */
export function replaceFromPage(
  typed: string,
  file: { readonly name: string; readonly pages: number },
  wanted: number,
):
  | { readonly ok: true; readonly from: number }
  | { readonly ok: false; readonly reason: 'not-a-page' | 'too-few'; readonly problem: string } {
  const text = typed.trim();
  const from = /^\d+$/.test(text) ? Number(text) : Number.NaN;
  if (!Number.isInteger(from) || from < 1 || from > file.pages) {
    return {
      ok: false,
      reason: 'not-a-page',
      problem: PdfPageReplaceCopy.notAPage(file.name, file.pages),
    };
  }
  const left = file.pages - from + 1;
  if (left < wanted) {
    return {
      ok: false,
      reason: 'too-few',
      problem: PdfPageReplaceCopy.tooFew(file.name, from, left, wanted),
    };
  }
  return { ok: true, from };
}

/**
 * Gives each page named its content, in order, as one step (organising-pages.md "Deleting, extracting and
 * replacing"): answers how many pages were replaced, 0 where the step was refused.
 */
export function replacePdfPages(
  { doc, undo }: { readonly doc: Y.Doc; readonly undo: PdfUndo | null },
  replacing: readonly { readonly page: PageName; readonly content: PageContent }[],
): number {
  if (replacing.length === 0) return 0;
  const changes = replacing.flatMap(({ page, content }) => pageReplaceChanges(doc, page, content));
  const apply = () => PdfChangeset.apply(doc, changes, PDF_LOCAL_ORIGIN);
  const result = undo ? undo.step({ page: replacing[0]!.page }, apply) : apply();
  if (!result.ok) {
    debugLog(`[pdf] pages-refused reason=${result.refusal}`);
    return 0;
  }
  debugLog(`[pdf] pages op=replace count=${replacing.length}`);
  track('Pdf', 'Changed', 'Pages.Replaced');
  return replacing.length;
}
