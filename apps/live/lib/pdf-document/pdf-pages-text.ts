// File > Download > Text (docs/specs/035-pdf-documents/files-print-and-sync.md "Text"): every page's text as it
// stands, read as Find and copying read it, so a scanned page's text is its recognised words; each page under a line
// naming it, its label in brackets where that is no number of its own, then a blank line. Lines end with a line feed.
import type { PdfEngine } from '@livedoc/pdf-documents';

/** What a page with no text says. */
export const NO_TEXT = '(No text)';

/** One page's text, with its number in the document and its label. */
export type PageTextRead = {
  readonly number: number;
  readonly label: string | null;
  readonly text: string;
};

const headingOf = ({ number, label }: PageTextRead): string =>
  label && label !== String(number) ? `Page ${number} (${label})` : `Page ${number}`;

/** A page's text with its lines ended by a line feed, each line's trailing spaces and the blank lines at its ends trimmed. */
function linesOf(text: string): string {
  const lines = text.split(/\r\n?|\n/).map((line) => line.trimEnd());
  const first = lines.findIndex((line) => line !== '');
  if (first < 0) return '';
  const last = lines.findLastIndex((line) => line !== '');
  return lines.slice(first, last + 1).join('\n');
}

/** The text file of the pages, each under its heading, a blank line between. */
export const pagesTextFile = (pages: readonly PageTextRead[]): string =>
  pages.map((page) => `${headingOf(page)}\n${linesOf(page.text) || NO_TEXT}\n`).join('\n');

/** Every page's text read in order, as a text file. */
export async function readPagesText(
  engine: Pick<PdfEngine, 'pageText'>,
  pages: readonly { readonly label: string | null }[],
): Promise<string> {
  const read: PageTextRead[] = [];
  for (const [index, page] of pages.entries()) {
    const text = await engine.pageText(index);
    read.push({ number: index + 1, label: page.label, text: text?.text ?? '' });
  }
  return pagesTextFile(read);
}
