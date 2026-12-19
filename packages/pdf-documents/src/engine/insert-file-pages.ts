// Pages of other files written into a file (docs/specs/035-pdf-documents/organising-pages.md "In the file": A page of
// another file): copied from the file's bytes as Combine files copies a file's pages, with what they reach and nothing
// twice; their marks and links each renamed for the inserted page; their fields joining the form, a field whose name the
// file holds renamed "name#<copy>"; a signature field emptied; a link to a named place led to the place's page; their
// PDF layers joined. Their structure, page labels, bookmarks, open action and properties stay behind. Written by copy
// number and then page name, the pages of one file and copy number together, so every reader names them alike.
import {
  PdfArray,
  PdfDict,
  PdfName,
  PdfRef,
  PdfString,
  type PDF,
  type PdfObject,
} from '@libpdf/core';
import { PageCopy } from '../page-copy';
import type { PageName } from '../page-name';
import type { InsertedPage } from '../page-order';
import { copierFor, joinForm, joinLayers, plainOf, type Form } from './combine-pdfs';

/** An inserted page of another file. */
type FilePage = InsertedPage & { readonly from: { readonly file: string; readonly index: number } };

/** The pages of one file and copy number, each place once, made plain: only those pages, unprotected. */
export type FilePageGroup = {
  readonly copy: number;
  /** The pages in the file's order, by their names: the plain file's pages, one for one. */
  readonly names: readonly PageName[];
  /** The file made plain; null where it is not to hand or cannot be read, its pages lost. */
  readonly plain: PDF | null;
};

/** What writing the pages of other files did, counted for its fingerprint. */
export type FilePagesWritten = {
  readonly pages: number;
  readonly files: number;
  readonly renamed: number;
  readonly marks: number;
  readonly lost: number;
};

const FIRST_COPY = 2;

const isFilePage = (page: InsertedPage): page is FilePage => 'file' in page.from;

const direct = (pdf: PDF, value: PdfObject | undefined): PdfObject | undefined =>
  value instanceof PdfRef ? (pdf.getObject(value) ?? undefined) : value;

const dictOf = (pdf: PDF, value: PdfObject | undefined): PdfDict | null => {
  const read = direct(pdf, value);
  return read instanceof PdfDict ? read : null;
};

const arrayOf = (pdf: PDF, value: PdfObject | undefined): PdfArray | null => {
  const read = direct(pdf, value);
  return read instanceof PdfArray ? read : null;
};

/**
 * The pages of other files among `inserted`, grouped by file and copy number in the order they are written, each file
 * read from `files` by its key and made plain with only the pages its group takes. A place asked twice in one group
 * goes to a group of its own, so each is a page of its own.
 */
export async function filePageGroups(
  inserted: readonly InsertedPage[],
  files: ReadonlyMap<string, Uint8Array>,
): Promise<FilePageGroup[]> {
  const ordered = inserted
    .filter(isFilePage)
    .map((page) => ({ page, copy: page.copy ?? FIRST_COPY }))
    .sort((a, b) => a.copy - b.copy || (a.page.name < b.page.name ? -1 : 1));
  const groups = new Map<string, { file: string; copy: number; pages: FilePage[] }>();
  for (const { page, copy } of ordered) {
    let round = 0;
    let key = `${page.from.file} ${copy} ${round}`;
    while (groups.get(key)?.pages.some((held) => held.from.index === page.from.index)) {
      round += 1;
      key = `${page.from.file} ${copy} ${round}`;
    }
    const group = groups.get(key) ?? { file: page.from.file, copy, pages: [] };
    group.pages.push(page);
    groups.set(key, group);
  }
  const made: FilePageGroup[] = [];
  for (const { file, copy, pages } of groups.values()) {
    const sorted = [...pages].sort((a, b) => a.from.index - b.from.index);
    const bytes = files.get(file);
    const plain = bytes
      ? await plainOf({
          bytes,
          pages: sorted.map(({ from }) => from.index),
          password: null,
          own: false,
        })
      : null;
    made.push({ copy, names: sorted.map(({ name }) => name), plain });
  }
  return made;
}

/** The form a file's fields join, made where it has none; its top-level names those its fields have now. */
function formOf(pdf: PDF, copy: number): Form {
  const catalog = pdf.getCatalog();
  let dict = dictOf(pdf, catalog.get('AcroForm'));
  if (!dict) {
    dict = new PdfDict();
    catalog.set('AcroForm', pdf.register(dict));
  }
  let fields = arrayOf(pdf, dict.get('Fields'));
  if (!fields) {
    fields = new PdfArray([]);
    dict.set('Fields', fields);
  }
  const names = new Set(
    fields.toArray().flatMap((field) => {
      const name = dictOf(pdf, field)?.getString('T')?.asString();
      return name === undefined ? [] : [name];
    }),
  );
  const rename = (name: string, taken: ReadonlySet<string>): string => {
    const first = PageCopy.fieldName(name, copy);
    let free = first;
    for (let again = 2; taken.has(free); again += 1) free = `${first}-${again}`;
    return free;
  };
  return { dict, fields, names, rename, renamed: 0 };
}

/** Each mark and link on the copied page renamed for the inserted page, by its own name or its object number. */
function renameMarks(plain: PDF, from: PdfDict, pdf: PDF, to: PdfDict, name: PageName): number {
  const theirs = arrayOf(plain, from.get('Annots'))?.toArray() ?? [];
  const ours = arrayOf(pdf, to.get('Annots'))?.toArray() ?? [];
  let renamed = 0;
  theirs.forEach((entry, at) => {
    const annotation = dictOf(plain, entry);
    const copy = dictOf(pdf, ours[at]);
    const subtype = annotation?.getName('Subtype')?.value;
    if (!annotation || !copy || subtype === 'Popup' || subtype === 'Widget') return;
    const own =
      annotation.getString('NM')?.asString() ||
      (entry instanceof PdfRef ? `o:${entry.objectNumber}` : '');
    if (!own) return;
    copy.set('NM', PdfString.fromString(PageCopy.markName(name, own)));
    renamed += 1;
  });
  return renamed;
}

/**
 * Appends the pages of each group to `pdf`, naming each in `refs` and by its object number in `names`; a group whose
 * file is not to hand counts its pages lost.
 */
export function writeFilePages(
  pdf: PDF,
  groups: readonly FilePageGroup[],
  refs: Map<PageName, PdfRef>,
  names: Map<number, PageName>,
): FilePagesWritten {
  let pages = 0;
  let files = 0;
  let renamed = 0;
  let marks = 0;
  let lost = 0;
  for (const { copy, names: named, plain } of groups) {
    if (!plain || plain.getPageCount() !== named.length) {
      lost += named.length;
      continue;
    }
    const copier = copierFor(plain, pdf);
    const made = copier.copyPages();
    if (dictOf(plain, plain.getCatalog().get('AcroForm'))) {
      const form = formOf(pdf, copy);
      joinForm(plain, pdf, copier, form);
      renamed += form.renamed;
    }
    joinLayers(plain, pdf, copier);
    plain.getPages().forEach(({ dict }, at) => {
      const ref = made[at]!;
      const name = named[at]!;
      const copied = pdf.getObject(ref);
      if (copied instanceof PdfDict) {
        copied.set('Type', PdfName.of('Page'));
        marks += renameMarks(plain, dict, pdf, copied, name);
      }
      refs.set(name, ref);
      names.set(ref.objectNumber, name);
    });
    pages += made.length;
    files += 1;
  }
  return { pages, files, renamed, marks, lost };
}
