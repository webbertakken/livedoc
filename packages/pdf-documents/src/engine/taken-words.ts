// The test of a file comments were taken out of (docs/specs/035-pdf-documents/files-print-and-sync.md "Taken out of the
// file"): the file written is read again, and its every text looked through for the words of each comment taken. A text
// says a comment's words more often than it may only where the comment is still there: a bookmark or a field that says
// the same by itself is counted before, and stays.
import { PdfRef, PdfString, type PDF, type PdfDict, type PdfObject } from '@libpdf/core';
import { COMMENTS_LEFT, type CommentsLeft } from '../comments-taken';
import { unreachedObjects } from './left-behind';
import { reachedFrom } from './reached-objects';
import { openWriter, savedWhole } from './writer';

/** How often each text is said. */
type Counts = Map<string, number>;

function count(counts: Counts, texts: Iterable<PdfObject>, by = 1): void {
  for (const each of texts) {
    if (!(each instanceof PdfString)) continue;
    const text = each.asString();
    if (text.trim() !== '') counts.set(text, (counts.get(text) ?? 0) + by);
  }
}

/** Every value a file written holds: what it leads to, and what nothing leads to, should anything be left. */
function* everyValue(pdf: PDF): Generator<PdfObject> {
  yield* reachedFrom(pdf, pdf.context.info.trailer);
  for (const object of unreachedObjects(pdf))
    yield* reachedFrom(pdf, object, (value) => !(value instanceof PdfRef));
}

/** What an annotation holds itself: never the page, the mark or the tag it names. */
const ownValues = (pdf: PDF, annotation: PdfDict): PdfObject[] =>
  [...annotation].flatMap(([, value]) => {
    const read = value instanceof PdfRef ? pdf.getObject(value) : value;
    return read ? [read] : [];
  });

/** The words said in a file before its comments are taken out of it, and those that leave with them. */
export class TakenWords {
  /** How often each text is said before anything is taken. */
  readonly #before: Counts = new Map();
  readonly #taken = new Set<PdfObject>();
  readonly #written: Counts = new Map();
  readonly #pdf: PDF;

  constructor(pdf: PDF) {
    this.#pdf = pdf;
    count(this.#before, reachedFrom(pdf, pdf.context.info.trailer));
  }

  /** Notes what an annotation says, before it is taken out. */
  take(annotation: PdfDict): void {
    for (const value of ownValues(this.#pdf, annotation)) this.#taken.add(value);
  }

  /** Notes what a mark no longer says of all it said, noted by `take` before. */
  keep(mark: PdfDict): void {
    for (const value of ownValues(this.#pdf, mark)) this.#taken.delete(value);
  }

  /** Notes words written in place of others. */
  write(words: Iterable<string>): void {
    for (const each of words) this.#written.set(each, (this.#written.get(each) ?? 0) + 1);
  }

  /** The file written whole, once it was read again and says no comment taken out of it. */
  async saved(password: string | null): Promise<Uint8Array<ArrayBuffer> | CommentsLeft | null> {
    const bytes = await savedWhole(this.#pdf);
    const taken: Counts = new Map();
    count(taken, this.#taken);
    if (taken.size === 0) return bytes;
    const again = await openWriter(bytes, password);
    if (!again) return null;
    const after: Counts = new Map();
    count(after, everyValue(again));
    for (const [text, times] of taken) {
      const may = (this.#before.get(text) ?? 0) - times + (this.#written.get(text) ?? 0);
      if ((after.get(text) ?? 0) > may) return COMMENTS_LEFT;
    }
    return bytes;
  }
}
