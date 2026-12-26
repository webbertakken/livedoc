// What a file's pages draw under their redactions cut out of it before the reader applies them, and the written file
// read again after (docs/specs/035-pdf-documents/redaction-and-protection.md "What applying does to the content", "The
// test of a redaction"). The writer's part of applying: the reader removes text and the pixels of pictures, and what
// it removes them from in a form, a pattern or a mask is laid on pages of its own for it (redaction-asides.ts).
import { PdfArray, PdfDict, PdfStream, type PDF, type PDFPage } from '@libpdf/core';
import { PDF_REDACTION_CHECK_SLACK_PT } from '../limits';
import { Mark, type Box, type Quad } from '../mark';
import { isBlankUnder } from './blank-pictures';
import { copyOf, ResourceLender } from './borrowed-resources';
import { emptyUndrawn } from './drawn-streams';
import { inherited } from './inherited';
import { contentStreamsOf, joinedContent, resolved } from './page-content';
import { layAsides, putAsidesBack } from './redaction-asides';
import {
  isRedact,
  redactBoxes,
  rectOf,
  type RedactionPage,
  type RedactionPages,
} from './redaction-annotations-file';
import { APPLIED_REDACTION_KEY } from './redaction-applied';
import { arrayOf, numbersOf } from './scale-annotations';
import { shared } from '../redaction-boxes';
import { removeTaggedWords } from './tagged-words';
import { tagsOf, type UnderKind } from './drawn-under';
import { UnderRedactions } from './under-redactions';

/** What a page keeps of itself beside its content: a small picture of it, and what programs wrote about it. */
const PAGE_LEFTOVERS = ['Thumb', 'PieceInfo', 'Metadata'] as const;
const APPLIED_BEFORE = new TextEncoder().encode(
  `/Artifact << /${APPLIED_REDACTION_KEY} true >> BDC\n`,
);
const APPLIED_AFTER = new TextEncoder().encode('\nEMC');

/** A file cut for the reader to apply its redactions to. */
export type CutFile = {
  /** The pages of the file and the asides' after them, each with its boxes. */
  readonly pages: RedactionPages;
  /** The file's pages that lost more than lay under their boxes. */
  readonly widened: ReadonlySet<number>;
  /** What was cut, by kind. */
  readonly found: ReadonlyMap<UnderKind, number>;
  /** Puts what the reader wrote back together. Throws where a part of it is missing. */
  readonly together: (written: PDF) => void;
};

const annotationsOf = (pdf: PDF, page: PdfDict): PdfDict[] => {
  const list = resolved(pdf, page.get('Annots'));
  if (!(list instanceof PdfArray)) return [];
  return list.toArray().flatMap((entry) => {
    const dict = resolved(pdf, entry);
    return dict instanceof PdfDict ? [dict] : [];
  });
};

const joined = (parts: readonly Uint8Array[]): Uint8Array => {
  const whole = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    whole.set(part, at);
    at += part.length;
  }
  return whole;
};

/**
 * A page's redactions made ready: each covers the upright boxes all of applying goes by, a slanted one its bounds, and
 * its look when applied says it is one, whoever made it, so the check knows it from what it hides. Answers whether one
 * was made to cover more.
 */
function readied(pdf: PDF, page: PdfDict): boolean {
  let isWider = false;
  for (const dict of annotationsOf(pdf, page)) {
    if (!isRedact(dict)) continue;
    const boxes = redactBoxes(pdf, dict);
    const points = numbersOf(pdf, dict.get('QuadPoints'));
    const isSlanted = (points ?? []).some((value, at) => {
      const box = boxes[Math.floor(at / 8)];
      return box !== undefined && value !== box[at % 2] && value !== box[(at % 2) + 2];
    });
    if (isSlanted) dict.set('QuadPoints', arrayOf(boxes.flatMap((box): Quad => Mark.quadOf(box))));
    isWider ||= isSlanted;
    const look = resolved(pdf, dict.get('RO'));
    if (!(look instanceof PdfStream)) continue;
    const content = look.getDecodedData();
    if (APPLIED_BEFORE.every((byte, at) => content[at] === byte)) continue;
    const own = copyOf(look) as PdfStream;
    own.setData(joined([APPLIED_BEFORE, content, APPLIED_AFTER]));
    dict.set('RO', pdf.register(own));
  }
  return isWider;
}

const pageResources = (pdf: PDF, page: PdfDict): PdfDict => {
  const own = resolved(pdf, inherited(pdf, page, 'Resources'));
  return own instanceof PdfDict ? own : new PdfDict();
};

/** What a page shows of itself: its crop box within its sheet. */
function shownOf(page: PDFPage): Box {
  const [crop, sheet] = [page.getCropBox(), page.getMediaBox()].map(
    ({ x, y, width, height }): Box => [x, y, x + width, y + height],
  );
  return shared(crop!, sheet!) ?? sheet!;
}

/** Cuts what each page draws under its boxes, in the writer's copy of the file. */
export function cutUnderRedactions(pdf: PDF, pages: RedactionPages): CutFile {
  const under = new UnderRedactions(pdf);
  const lender = new ResourceLender(pdf);
  const widened = new Set<number>();
  const all = pdf.getPages();
  for (const [at, { boxes }] of pages) {
    const page = all[at]!.dict;
    if (readied(pdf, page)) widened.add(at);
    for (const key of PAGE_LEFTOVERS) page.delete(key);
    const content = joinedContent(contentStreamsOf(pdf, page));
    if (!content) continue;
    // A form of the page's that names no resources is given its own, so the page keeps only what it names itself.
    const read = under.page(content, lender.lent(pageResources(pdf, page)), boxes, {
      tags: tagsOf(page),
      shown: shownOf(all[at]!),
    });
    if (under.widened()) widened.add(at);
    page.set('Contents', pdf.register(new PdfStream(undefined, read.content)));
    page.set('Resources', pdf.register(read.resources));
  }
  removeTaggedWords(pdf, under.tagged);
  if (under.found.size > 0) emptyUndrawn(pdf, under.replaced, under.type3);
  const first = pdf.getPageCount();
  const asides = layAsides(pdf, under.asides);
  return {
    pages: new Map<number, RedactionPage>([...pages, ...asides]),
    widened,
    found: under.found,
    together: (written) => putAsidesBack(written, under.asides, first),
  };
}

/** What a written file still holds under the boxes its redactions had. */
export type LeftUnder = {
  readonly found: ReadonlyMap<UnderKind | 'annotation', number>;
  /** Pages laid at the end of the file for the reader to look for text on; none where nothing is left for it. */
  readonly asides: RedactionPages;
};

const within = ([left, bottom, right, top]: Box): Box[] => {
  const by = PDF_REDACTION_CHECK_SLACK_PT;
  const box: Box = [left + by, bottom + by, right - by, top - by];
  return box[0] < box[2] && box[1] < box[3] ? [box] : [];
};

/** Reads a written file's pages again for all they draw under `pages`' boxes. */
export function leftUnderRedactions(pdf: PDF, pages: RedactionPages): LeftUnder {
  const under = new UnderRedactions(pdf, (picture, matrix, boxes) =>
    isBlankUnder(pdf, picture, matrix, boxes),
  );
  const found = new Map<UnderKind | 'annotation', number>();
  const all = pdf.getPages();
  for (const [at, page] of pages) {
    const boxes = page.boxes.flatMap(within);
    const { dict } = all[at]!;
    const streams = contentStreamsOf(pdf, dict);
    const content = joinedContent(streams);
    if (content) under.page(content, pageResources(pdf, dict), boxes, { shown: shownOf(all[at]!) });
    else found.set('unread', 1);
    const marks = annotationsOf(pdf, dict).filter((each) => {
      const rect = rectOf(pdf, each);
      return rect && boxes.some((box) => shared(rect, box) !== null);
    });
    if (marks.length > 0) found.set('annotation', (found.get('annotation') ?? 0) + marks.length);
  }
  for (const [kind, count] of under.found) found.set(kind, (found.get(kind) ?? 0) + count);
  return { found, asides: layAsides(pdf, under.asides) };
}
