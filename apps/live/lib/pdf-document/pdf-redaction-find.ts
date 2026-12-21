// Find text to redact across a PDF (docs/specs/035-pdf-documents/redaction-and-protection.md "Finding text to
// redact"): each page's text read in turn and searched, told as it goes, at most PDF_REDACTION_FIND_MAX results listed.
// A result keeps what marking and listing it need: its glyphs' quads, its text and its line; and whether a redaction
// mark covers it already.
import {
  PDF_REDACTION_FIND_MAX,
  RedactionFind,
  TextRange,
  type PageText,
  type Quad,
  type RedactionMark,
  type RedactionSearch,
  type TextSpan,
} from '@livedoc/pdf-documents';
import { snippetOf, type PdfFindSnippet } from './pdf-find';

export type RedactionFound = {
  /** Its page and where its text starts there: the same for the same match each search. */
  readonly id: string;
  readonly page: number;
  readonly span: TextSpan;
  readonly quads: readonly Quad[];
  /** The text it would remove, its spaces made one. */
  readonly text: string;
  readonly snippet: PdfFindSnippet;
  /** Whether a redaction mark covers it already. */
  readonly marked: boolean;
};

export type RedactionFindProgress = {
  readonly results: readonly RedactionFound[];
  /** The pages searched so far. */
  readonly searched: number;
  /** Whether more were found than are listed: the search stopped there. */
  readonly more: boolean;
};

const centre = (quad: Quad): { x: number; y: number } => ({
  x: (quad[0] + quad[2] + quad[4] + quad[6]) / 4,
  y: (quad[1] + quad[3] + quad[5] + quad[7]) / 4,
});

const inside = ({ x, y }: { x: number; y: number }, quad: Quad): boolean => {
  const xs = [quad[0], quad[2], quad[4], quad[6]];
  const ys = [quad[1], quad[3], quad[5], quad[7]];
  return (
    x >= Math.min(...xs) && x <= Math.max(...xs) && y >= Math.min(...ys) && y <= Math.max(...ys)
  );
};

/** Whether every glyph box of `quads` lies, by its centre, under a quad of one of `marks`. */
export const coveredBy = (quads: readonly Quad[], marks: readonly RedactionMark[]): boolean =>
  quads.length > 0 &&
  quads.every((quad) =>
    marks.some((mark) => mark.quads.some((held) => inside(centre(quad), held))),
  );

/**
 * Searches each of `pages` pages' text for `search`, telling `onProgress` after every page; stops before the next page
 * once `stopped` says a newer search began, and once more than `most` are found. `marksOn` are each page's redaction
 * marks now.
 */
export async function searchToRedact(
  read: (index: number) => Promise<PageText | null>,
  pages: number,
  search: RedactionSearch,
  {
    marksOn,
    onProgress,
    stopped,
    most = PDF_REDACTION_FIND_MAX,
  }: {
    marksOn: (index: number) => readonly RedactionMark[];
    onProgress: (now: RedactionFindProgress) => void;
    stopped: () => boolean;
    most?: number;
  },
): Promise<void> {
  const results: RedactionFound[] = [];
  if (RedactionFind.isEmpty(search)) return onProgress({ results, searched: pages, more: false });
  for (let page = 0; page < pages; page += 1) {
    if (stopped()) return;
    const text = await read(page);
    if (stopped()) return;
    for (const span of text ? RedactionFind.spans(text.text, search) : []) {
      if (results.length === most)
        return onProgress({ results: [...results], searched: page + 1, more: true });
      const quads = TextRange.quads(text!, [span]);
      results.push({
        id: `${page}:${span[0]}`,
        page,
        span,
        quads,
        text: snippetOf(text!.text, span).match.trim(),
        snippet: snippetOf(text!.text, span),
        marked: coveredBy(quads, marksOn(page)),
      });
    }
    onProgress({ results: [...results], searched: page + 1, more: false });
  }
}
