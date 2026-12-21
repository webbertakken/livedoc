// A PDF tab's search text (docs/specs/013-workspace/content-search.md "What is searched"; docs/specs/035-pdf-documents/
// starting-and-finding.md "Finding it"): page by page in the order the pages stand, each page its own text (or its
// recognised words where it has none), then the words of the Text marks on it, then its comments. Pages are parted by
// a form feed, so a match names its page. The stored file's text is read once per stored file, by the engine where
// the server may read it (`readStoredText`); everything else comes from the live changes. Pure.
import type * as Y from 'yjs';
import type { PageName } from './page-name';
import { PdfLiveChanges } from './live-changes';
import { Mark } from './mark';
import { RecognisedPage } from './recognised-page';
import { PdfThreads } from './threads';

/** What parts one page's text from the next in a PDF's search text. */
export const PDF_SEARCH_PAGE_BREAK = '\f';

/** The stored file's text, by its pages' names, as the engine read it. */
export type StoredText = {
  readonly names: readonly PageName[];
  readonly texts: readonly string[];
};

const clean = (text: string): string => text.replaceAll(PDF_SEARCH_PAGE_BREAK, ' ').trim();

/**
 * The search text of the pages as they stand: one part a page, each opening with a page break. `stored` is null where
 * the stored file's text is not known (protected, past the server's cap, unreadable): the pages then hold only what
 * the live changes give them.
 */
export function pdfSearchText(stored: StoredText | null, live: Y.Doc): string {
  const names = stored?.names ?? [];
  const own = new Map(names.map((name, at) => [name, stored?.texts[at] ?? '']));
  const order = PdfLiveChanges.pageOrder(live, names);
  const recognised = PdfLiveChanges.recognised(live);
  const marks = PdfLiveChanges.marks(live);
  const pageOf = new Map(marks.map((mark) => [mark.id, mark.page]));
  const threads = PdfThreads.read(live);
  // Pages whose names the stored file does not give (it was not read) still carry their marks, in the marks' order.
  const pages = stored ? order : [...new Set(marks.map((mark) => mark.page))];
  return pages
    .map((page) => {
      const text = own.get(page) ?? '';
      const layer = recognised.get(page);
      const words = /\S/u.test(text) ? text : layer ? RecognisedPage.pageText(layer).text : '';
      const marked = marks
        .filter((mark) => mark.page === page && Mark.isText(mark))
        .map((mark) => (Mark.isText(mark) ? mark.text : ''));
      const comments = threads
        .filter((thread) => pageOf.get(thread.mark) === page)
        .flatMap((thread) => thread.comments.map((comment) => comment.text));
      const parts = [words, ...marked, ...comments].map(clean).filter((part) => part !== '');
      return PDF_SEARCH_PAGE_BREAK + parts.join('\n');
    })
    .join('');
}

/** Why the stored file's text could not be read. */
export type StoredTextRefusal = 'pdf_protected' | 'pdf_unreadable';
