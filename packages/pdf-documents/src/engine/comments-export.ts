// Export comments (docs/specs/035-pdf-documents/comments.md "Export comments"): what a bake of the open PDF wrote,
// read back as annotations for a comments file. The marks asked for, every reply, state and member answering them,
// each naming its page from 0. Popups, links and fields are never comments; neither is what XFDF cannot name.
import { PdfDict, PdfRef, type PDF } from '@libpdf/core';
import type { CommentsExported, CommentsFileFormat } from '../comments-file';
import { PDF_PAGE_MAX_MARKS } from '../limits';
import { writeFdf } from './comments-fdf-write';
import { writeXfdf } from './comments-xfdf-write';
import { nameOf } from './page-annotations';
import { openWriter } from './writer';

/** The annotation kinds a comments file carries: every markup kind both formats name, sounds and attachments aside. */
export const EXPORTED_KINDS = [
  'Text',
  'FreeText',
  'Line',
  'Square',
  'Circle',
  'Polygon',
  'PolyLine',
  'Highlight',
  'Underline',
  'Squiggly',
  'StrikeOut',
  'Stamp',
  'Caret',
  'Ink',
] as const;

const EXPORTED = new Set<string>(EXPORTED_KINDS);

/** An annotation as a comments file writes it: its page from 0, its name, its entries, the name of what it answers. */
export type ExportedAnnotation = {
  readonly page: number;
  readonly name: string;
  readonly dict: PdfDict;
  readonly irt: string | null;
};

type Found = ExportedAnnotation & {
  readonly object: number | null;
  readonly answers: number | null;
};

/** Every annotation of the kinds a comments file carries, page by page, in each page's order. */
function foundIn(pdf: PDF): Found[] {
  const resolve = pdf.getObject.bind(pdf);
  return pdf.getPages().flatMap((page, index) => {
    const entries = page.dict.getArray('Annots', resolve)?.toArray() ?? [];
    return entries.slice(0, PDF_PAGE_MAX_MARKS).flatMap((entry): Found[] => {
      const dict = entry instanceof PdfRef ? resolve(entry) : entry;
      const name = nameOf(pdf, entry);
      if (!(dict instanceof PdfDict) || !name) return [];
      if (!EXPORTED.has(dict.getName('Subtype')?.value ?? '')) return [];
      const irt = dict.get('IRT');
      return [
        {
          page: index,
          name,
          dict,
          irt: null,
          object: entry instanceof PdfRef ? entry.objectNumber : null,
          answers: irt instanceof PdfRef ? irt.objectNumber : null,
        },
      ];
    });
  });
}

/**
 * The annotations a comments file holds: each named in `marks` (every one where it is null) and, answering one of them
 * however deep, every reply, state and grouped member. A reply whose mark the file lacks is a mark of its own.
 */
export function exportedAnnotations(
  pdf: PDF,
  marks: ReadonlySet<string> | null,
): ExportedAnnotation[] {
  const found = foundIn(pdf);
  const byObject = new Map(found.flatMap((f) => (f.object === null ? [] : [[f.object, f]])));
  /** Whether the annotation, or any it answers however deep, is asked for; a loop of replies ends where it began. */
  const asked = (f: Found): boolean => {
    if (marks === null) return true;
    const seen = new Set<Found>();
    for (let at: Found | undefined = f; at && !seen.has(at);) {
      if (marks.has(at.name)) return true;
      seen.add(at);
      at = at.answers === null ? undefined : byObject.get(at.answers);
    }
    return false;
  };
  return found.filter(asked).map(({ page, name, dict, answers }) => {
    const answered = answers === null ? undefined : byObject.get(answers);
    return { page, name, dict, irt: answered ? answered.name : null };
  });
}

/**
 * The comments of a baked PDF as a comments file in `format`, for the PDF `pdfName`: the marks named in `marks` with
 * their threads (every one where it is null). Null where the writer cannot read the file. The bytes are never touched.
 */
export async function exportComments(
  bytes: Uint8Array,
  format: CommentsFileFormat,
  marks: readonly string[] | null,
  pdfName: string,
  password: string | null,
): Promise<CommentsExported | null> {
  const pdf = await openWriter(bytes, password);
  if (!pdf) return null;
  const annotations = exportedAnnotations(pdf, marks === null ? null : new Set(marks));
  const resolve = pdf.getObject.bind(pdf);
  const written =
    format === 'xfdf'
      ? new TextEncoder().encode(writeXfdf(annotations, pdfName, resolve))
      : writeFdf(annotations, pdfName, resolve);
  return { bytes: written, count: annotations.length };
}
