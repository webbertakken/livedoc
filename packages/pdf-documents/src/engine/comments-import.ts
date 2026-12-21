// Import comments (docs/specs/035-pdf-documents/comments.md "Import comments"): a comments file read onto the open PDF
// through the engine itself. Its annotations are written onto blank pages of this PDF's boxes and turns, into a PDF
// held only in memory, which a reader of its own reads as it reads any file: so an import is bounded and judged as an
// opened file is. What it answers is that file's marks LiveDoc makes and their threads, each on this PDF's page.
import {
  PDF,
  PdfArray,
  PdfDict,
  PdfName,
  PdfNumber,
  PdfString,
  type PdfObject,
  type PdfRef,
} from '@libpdf/core';
import type {
  CommentsFileFormat,
  CommentsFileRead,
  CommentsImported,
  ImportedAnnotation,
} from '../comments-file';
import { canonical } from '../canonical';
import { readFdf } from './comments-fdf-read';
import { readXfdf } from './comments-xfdf-read';
import type { PageInfo } from '../engine-contract';
import type { Mark } from '../mark';
import { PDF_IMPORT_COMMENTS_MAX_BYTES } from '../limits';
import { readThreads } from './read-threads';
import { PdfReader, type Pdfium } from './reader';

/** A page of the open PDF as an import lays it out: its box in the file, and its turn. */
export type ImportPage = {
  readonly info: PageInfo;
  readonly box: readonly [number, number, number, number];
};

/** The comments file read, by its format: FDF as PDF syntax, XFDF as UTF-8 XML. */
function readFile(bytes: Uint8Array, format: CommentsFileFormat): CommentsFileRead {
  if (format === 'fdf') return readFdf(bytes);
  try {
    return readXfdf(new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(bytes));
  } catch {
    return { ok: false, refusal: 'format' };
  }
}

const numbers = (values: readonly number[]) => PdfArray.of(...values.map((n) => PdfNumber.of(n)));
const text = (value: string) => PdfString.fromString(value);
const number = (value: number) => PdfNumber.of(value);
const asName = (value: string) => PdfName.of(value);

/** An annotation's entries as PDF writes them, but what it answers: that is set once every one is in the file. */
export function entriesOf(a: ImportedAnnotation, name: string): PdfDict {
  const entries: Record<string, PdfObject> = {
    Type: PdfName.of('Annot'),
    Subtype: PdfName.of(a.kind),
    Rect: numbers(a.rect),
    NM: text(name),
    F: PdfNumber.of(a.flags),
  };
  const set = <T>(key: string, value: T | null, as: (value: T) => PdfObject) => {
    if (value !== null) entries[key] = as(value);
  };
  set('C', a.colour, numbers);
  set('IC', a.interior, numbers);
  set('CA', a.opacity, number);
  set('T', a.title, text);
  set('Subj', a.subject, text);
  set('Contents', a.contents, text);
  set('M', a.modified, text);
  set('CreationDate', a.created, text);
  set('State', a.state, text);
  set('StateModel', a.stateModel, text);
  set('Name', a.icon, asName);
  set('QuadPoints', a.quads, numbers);
  set('InkList', a.ink, (strokes) => PdfArray.of(...strokes.map(numbers)));
  set('L', a.line, numbers);
  set('LE', a.ends, (ends) => PdfArray.of(...ends.map((end) => PdfName.of(end))));
  set('Vertices', a.vertices, numbers);
  set('Q', a.justification, number);
  set('DA', a.appearance, text);
  set('DS', a.textStyle, text);
  set('Rotate', a.rotation, number);
  if (a.width !== null || a.style !== null || a.dashes !== null) {
    const border: Record<string, PdfObject> = {};
    if (a.width !== null) border.W = PdfNumber.of(a.width);
    if (a.style !== null) border.S = PdfName.of(a.style);
    if (a.dashes !== null) border.D = numbers(a.dashes);
    entries.BS = PdfDict.of(border);
  }
  return PdfDict.of(entries);
}

/** A name the reader gives an unnamed mark by its object: in another file it is another mark's. */
const BY_OBJECT = /^o:\d+$/;

/** FNV-1a over a string's UTF-16 units, as 8 hex digits: a name from what an annotation says, never a secret. */
function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let at = 0; at < text.length; at += 1) {
    hash ^= text.charCodeAt(at);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/**
 * The name an imported mark takes: the file's own, or, where it gives none or one by its object, one made from all it
 * says, so importing the same file again finds it here (comments.md "Import comments").
 */
export function importedName(a: ImportedAnnotation): string {
  if (a.name !== null && !BY_OBJECT.test(a.name)) return a.name;
  const said = canonical({ ...a, name: null }) ?? '';
  return `imported:${fnv1a(said)}${fnv1a(`${said.length}${said}`)}`;
}

/** The annotations on blank pages of the open PDF's boxes and turns, as a PDF of their own; the names they took. */
async function laidOut(
  annotations: readonly ImportedAnnotation[],
  pages: readonly ImportPage[],
): Promise<Uint8Array> {
  const pdf = PDF.create();
  const blank = pages.map(({ info, box }) => {
    const turned = info.rotation === 90 || info.rotation === 270;
    const page = pdf.addPage({
      width: turned ? info.height : info.width,
      height: turned ? info.width : info.height,
    });
    page.dict.set('MediaBox', numbers(box));
    if (info.rotation !== 0) page.dict.set('Rotate', PdfNumber.of(info.rotation));
    return page;
  });
  const named = new Map<string, PdfRef>();
  const placed = annotations.map((a) => {
    const dict = entriesOf(a, importedName(a));
    const ref = pdf.register(dict);
    if (a.name !== null && !named.has(a.name)) named.set(a.name, ref);
    const page = blank[a.page]!;
    const list = page.dict.getArray('Annots');
    if (list) list.push(ref);
    else page.dict.set('Annots', PdfArray.of(ref));
    return { a, dict };
  });
  for (const { a, dict } of placed) {
    const answered = a.irt === null ? undefined : named.get(a.irt);
    if (!answered) continue;
    dict.set('IRT', answered);
    if (a.grouped) dict.set('RT', PdfName.of('Group'));
  }
  return pdf.save();
}

/**
 * The comments file's marks and threads on the open PDF's pages, but those `held` (the ids of the open file's own
 * marks); refused where it is past the cap, not a comments file LiveDoc reads, or holds none. A reader of its own reads
 * them, and is closed after.
 */
export async function importComments(
  bytes: Uint8Array,
  format: CommentsFileFormat,
  pages: readonly ImportPage[],
  pdfium: Pdfium,
  held: ReadonlySet<string> = new Set(),
): Promise<CommentsImported> {
  if (bytes.byteLength > PDF_IMPORT_COMMENTS_MAX_BYTES) return { ok: false, refusal: 'size' };
  const read = readFile(bytes, format);
  if (!read.ok) return read;
  const onPages = read.annotations.filter((a) => a.page < pages.length);
  const skippedPages = read.annotations.length - onPages.length;
  if (onPages.length === 0)
    return { ok: true, marks: [], threads: [], skippedPages, already: 0, skipped: read.skipped };
  const file = await laidOut(onPages, pages);
  const reader = new PdfReader(pdfium);
  try {
    const opened = reader.open(file);
    if (!opened.ok) return { ok: false, refusal: 'format' };
    const marks: Mark[] = [];
    // Each annotation that is no mark LiveDoc makes, and answers none: a kind not made here.
    let notMarks = 0;
    let already = 0;
    pages.forEach(({ info }, index) => {
      for (const m of reader.fileMarks(index)) {
        if (m.mark && (m.answers === null || m.answers.grouped)) {
          if (held.has(m.mark.id)) already += 1;
          else marks.push({ ...m.mark, page: info.name });
        } else if (!m.mark && m.answers === null) notMarks += 1;
      }
    });
    const ids = new Set(marks.map((mark) => mark.id));
    const threads = readThreads(
      await PDF.load(file),
      pages.map(({ info }) => info.name),
    ).filter((thread) => ids.has(thread.mark));
    return { ok: true, marks, threads, skippedPages, already, skipped: read.skipped + notMarks };
  } finally {
    reader.close();
  }
}
