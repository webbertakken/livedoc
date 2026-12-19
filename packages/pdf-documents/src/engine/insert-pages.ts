// Inserted pages written into a file (docs/specs/035-pdf-documents/organising-pages.md "In the file"): appended at the
// end of the file, each after the page it copies, then put in the order as any other page. A blank page is an empty
// page of its size. A copy is the page as the file has it: its content streams copied byte for byte, its fonts and
// pictures shared; its marks and links copied, each named for the copy and its own name, without their comments or
// replies; its fields copied, each a field of its own renamed "name#<copy>"; no signature field, no place in the
// structure. Run on the file the engine shows and on the file a bake writes alike, so both name everything the same.
import {
  PdfArray,
  PdfDict,
  PdfName,
  PdfNumber,
  PdfRef,
  PdfStream,
  PdfString,
  type PDF,
  type PdfObject,
} from '@libpdf/core';
import type { PdfEngineLog } from '../engine-contract';
import { PageCopy } from '../page-copy';
import { PageName } from '../page-name';
import type { InsertedPage } from '../page-order';
import { inherited } from './inherited';
import {
  filePageGroups,
  writeFilePages,
  type FilePageGroup,
  type FilePagesWritten,
} from './insert-file-pages';
import { openWriter } from './writer';

/** What an insert wrote: the inserted pages' names by their object numbers, and counts for its fingerprint. */
export type PagesInserted = {
  readonly names: ReadonlyMap<number, PageName>;
  readonly count: number;
  readonly copies: number;
  readonly blank: number;
  readonly fields: number;
  readonly marks: number;
  /** Copies whose page the file does not hold, and pages of files not to hand. */
  readonly lost: number;
  /** The pages of other files written. */
  readonly files: FilePagesWritten;
};

/** What a page takes from the pages above it where it does not say (ISO 32000-2, 7.7.3.4). */
const INHERITED = ['Resources', 'MediaBox', 'CropBox', 'Rotate'] as const;
/** What a copy leaves behind: its place in the tree, the structure, article beads and a thumbnail of the old page. */
const LEFT = ['Parent', 'StructParents', 'B', 'Thumb', 'Annots'] as const;
/** The marks whose `Contents` is their comment, not their words (ISO 32000-2, 12.5.6.2); a FreeText's are its words. */
const COMMENTED = new Set([
  'Text',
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
  'FileAttachment',
  'Sound',
  'Redact',
]);

const keyOf = (ref: PdfRef): string => `${ref.objectNumber} ${ref.generation}`;

type Copying = {
  readonly pdf: PDF;
  /** The copy's page name and its field copies' number. */
  readonly name: PageName;
  readonly copy: number;
  fields: number;
  marks: number;
};

const resolve = (pdf: PDF, value: PdfObject | undefined): PdfObject | undefined =>
  value instanceof PdfRef ? (pdf.getObject(value) ?? undefined) : value;

const dictOf = (pdf: PDF, value: PdfObject | undefined): PdfDict | null => {
  const read = resolve(pdf, value);
  return read instanceof PdfDict ? read : null;
};

/** A stream copied whole, its dictionary and its bytes as they are, as a new object. */
function copyStream(pdf: PDF, value: PdfObject | undefined): PdfObject | undefined {
  const stream = resolve(pdf, value);
  return stream instanceof PdfStream
    ? pdf.register(new PdfStream(stream.clone(), stream.data))
    : value;
}

/** The page's content streams copied, so an edit written into one page never reaches the other. */
function copyContents(pdf: PDF, contents: PdfObject | undefined): PdfObject | undefined {
  const read = resolve(pdf, contents);
  if (read instanceof PdfArray)
    return new PdfArray(read.toArray().map((part) => copyStream(pdf, part) ?? part));
  return copyStream(pdf, contents);
}

/** A widget's appearances copied, so a value filled into the copy draws into its own. */
function copyAppearances(pdf: PDF, widget: PdfDict): void {
  const appearances = dictOf(pdf, widget.get('AP'));
  if (!appearances) return;
  const copied = appearances.clone();
  for (const kind of ['N', 'R', 'D']) {
    const face = resolve(pdf, copied.get(kind));
    if (face instanceof PdfStream) copied.set(kind, copyStream(pdf, copied.get(kind))!);
    else if (face instanceof PdfDict) {
      const states = face.clone();
      for (const state of [...states.keys()])
        states.set(state, copyStream(pdf, states.get(state))!);
      copied.set(kind, states);
    }
  }
  widget.set('AP', copied);
}

/** The list a field is one of: its parent's kids, or the form's fields; null where the file has no form to hold it. */
function siblingsOf(pdf: PDF, field: PdfDict): PdfArray | null {
  const parent = dictOf(pdf, field.get('Parent'));
  if (parent) {
    const kids = resolve(pdf, parent.get('Kids'));
    if (kids instanceof PdfArray) return kids;
    const made = new PdfArray([]);
    parent.set('Kids', made);
    return made;
  }
  const form = dictOf(pdf, pdf.getCatalog().get('AcroForm'));
  if (!form) return null;
  const fields = resolve(pdf, form.get('Fields'));
  if (fields instanceof PdfArray) return fields;
  const made = new PdfArray([]);
  form.set('Fields', made);
  return made;
}

/** The copy's partial name: "name#<copy>", or "name#<copy>-2" and on where a sibling has it already. */
function copyName(pdf: PDF, siblings: PdfArray, partial: string, copy: number): string {
  const taken = new Set(
    siblings.toArray().flatMap((kid) => {
      const name = dictOf(pdf, kid)?.getString('T')?.asString();
      return name === undefined ? [] : [name];
    }),
  );
  const first = PageCopy.fieldName(partial, copy);
  let name = first;
  for (let again = 2; taken.has(name); again += 1) name = `${first}-${again}`;
  return name;
}

/**
 * Makes the copied widget a field of its own (organising-pages.md "Moving and duplicating"): a widget that is its own
 * field is renamed in place; one that is a kid of a field gets a copy of that field, made once a page, renamed. Each
 * new field is listed beside the one it copies.
 */
function copyField(
  copying: Copying,
  source: PdfDict,
  widget: PdfDict,
  widgetRef: PdfRef,
  made: Map<string, PdfRef>,
): void {
  const { pdf, copy } = copying;
  const partial = source.getString('T')?.asString();
  if (partial !== undefined) {
    const siblings = siblingsOf(pdf, source);
    if (!siblings) return;
    widget.set('T', PdfString.fromString(copyName(pdf, siblings, partial, copy)));
    siblings.push(widgetRef);
    copying.fields += 1;
    return;
  }
  const parentRef = source.get('Parent');
  const field = dictOf(pdf, parentRef);
  if (!(parentRef instanceof PdfRef) || !field) return;
  let copied = made.get(keyOf(parentRef));
  if (!copied) {
    const siblings = siblingsOf(pdf, field);
    const own = field.getString('T')?.asString() ?? '';
    const clone = field.clone();
    clone.set('Kids', new PdfArray([]));
    if (siblings) clone.set('T', PdfString.fromString(copyName(pdf, siblings, own, copy)));
    copied = pdf.register(clone);
    siblings?.push(copied);
    made.set(keyOf(parentRef), copied);
    copying.fields += 1;
  }
  widget.set('Parent', copied);
  const kids = dictOf(pdf, copied)?.get('Kids');
  if (kids instanceof PdfArray) kids.push(widgetRef);
}

/** The page's marks, links and fields copied onto the copy at `pageRef`; answers the copy's list. */
function copyAnnotations(copying: Copying, source: PdfDict, pageRef: PdfRef): PdfArray {
  const { pdf, name } = copying;
  const list = resolve(pdf, source.get('Annots'));
  const out = new PdfArray([]);
  if (!(list instanceof PdfArray)) return out;
  const copied = new Map<string, PdfRef>();
  const grouped: [PdfDict, PdfObject][] = [];
  const fields = new Map<string, PdfRef>();
  for (const entry of list.toArray()) {
    const annotation = dictOf(pdf, entry);
    if (!annotation) continue;
    const subtype = annotation.getName('Subtype')?.value;
    const answers = annotation.get('IRT');
    const group = annotation.getName('RT')?.value === 'Group';
    // A pop-up and a reply are a mark's comments: a copy holds none.
    if (subtype === 'Popup' || (answers !== undefined && !group)) continue;
    const widget = subtype === 'Widget';
    const type = resolve(pdf, inherited(pdf, annotation, 'FT'));
    if (widget && type instanceof PdfName && type.value === 'Sig') continue;
    const copy = annotation.clone();
    copy.set('P', pageRef);
    copy.delete('Popup');
    copy.delete('StructParent');
    if (widget) copyAppearances(pdf, copy);
    else {
      const own =
        annotation.getString('NM')?.asString() ||
        (entry instanceof PdfRef ? `o:${entry.objectNumber}` : '');
      if (own) copy.set('NM', PdfString.fromString(PageCopy.markName(name, own)));
      if (subtype && COMMENTED.has(subtype)) {
        copy.delete('Contents');
        copy.delete('RC');
      }
      copying.marks += 1;
    }
    const ref = pdf.register(copy);
    if (entry instanceof PdfRef) copied.set(keyOf(entry), ref);
    if (answers !== undefined) grouped.push([copy, answers]);
    if (widget) copyField(copying, annotation, copy, ref, fields);
    out.push(ref);
  }
  // A group's members answer the copy of its head; one whose head was not copied stands alone.
  for (const [copy, head] of grouped) {
    const to = head instanceof PdfRef ? copied.get(keyOf(head)) : undefined;
    if (to) copy.set('IRT', to);
    else {
      copy.delete('IRT');
      copy.delete('RT');
    }
  }
  return out;
}

/** The page at `sourceRef` copied as a new page object, not yet in the page tree. */
function copyPage(copying: Copying, sourceRef: PdfRef): PdfRef | null {
  const { pdf } = copying;
  const source = dictOf(pdf, sourceRef);
  if (!source) return null;
  const page = source.clone();
  for (const key of INHERITED)
    if (!page.has(key)) {
      const value = inherited(pdf, source, key);
      if (value !== undefined) page.set(key, value);
    }
  for (const key of LEFT) page.delete(key);
  const contents = copyContents(pdf, source.get('Contents'));
  if (contents) page.set('Contents', contents);
  page.set('Type', PdfName.of('Page'));
  const ref = pdf.register(page);
  const annotations = copyAnnotations(copying, source, ref);
  if (annotations.length > 0) page.set('Annots', annotations);
  return ref;
}

/**
 * Appends the inserted pages to the file, in the order given, each copy after the page it copies; `own` names the
 * file's pages in its order. The pages the file holds after it, by name, are the file's own and these.
 */
export function insertPages(
  pdf: PDF,
  own: readonly PageName[],
  inserted: readonly InsertedPage[],
  groups: readonly FilePageGroup[] = [],
): PagesInserted {
  const refs = new Map<PageName, PdfRef>(
    pdf.getPages().flatMap((page, at) => {
      const name = own[at];
      return name ? [[name, page.ref] as const] : [];
    }),
  );
  const names = new Map<number, PageName>();
  // organising-pages.md "In the file": the pages of other files first, by copy number and page name.
  const files = writeFilePages(pdf, groups, refs, names);
  let copies = 0;
  let blank = 0;
  let lost = files.lost;
  let fields = files.renamed;
  let marks = files.marks;
  for (const { name, from, copy } of inserted) {
    let ref: PdfRef | null;
    if ('file' in from) continue;
    if ('size' in from) {
      const page = pdf.addPage({ width: from.size[0], height: from.size[1] });
      // Upright whatever the tree above it says: a blank page is the size it was asked to be, as shown.
      page.dict.set('Rotate', PdfNumber.of(0));
      ref = page.ref;
      blank += 1;
    } else {
      const source = refs.get(from.page);
      const copying: Copying = { pdf, name, copy: copy ?? 2, fields: 0, marks: 0 };
      ref = source ? copyPage(copying, source) : null;
      if (!ref) {
        lost += 1;
        continue;
      }
      // A negative place appends.
      pdf.insertPage(-1, ref);
      copies += 1;
      fields += copying.fields;
      marks += copying.marks;
    }
    refs.set(name, ref);
    names.set(ref.objectNumber, name);
  }
  return {
    names,
    count: blank + copies + files.pages,
    copies,
    blank,
    fields,
    marks,
    lost,
    files,
  };
}

/** The names of a file's pages in its order: each inserted page by `names`, every other by its object number. */
export const pageNamesOf = (pdf: PDF, names: ReadonlyMap<number, PageName>): PageName[] =>
  pdf
    .getPages()
    .map((page) => names.get(page.ref.objectNumber) ?? PageName.ofObject(page.ref.objectNumber));

/**
 * The stored file with the inserted pages `pick` names from its own pages written in, and their names by object
 * number; the stored file itself where none is, null where the writer cannot read it. The stored bytes are never
 * touched.
 */
export async function withInsertedPages(
  stored: Uint8Array<ArrayBuffer>,
  password: string | null,
  pick: (own: readonly PageName[]) => readonly InsertedPage[],
  log: PdfEngineLog = () => {},
  files: ReadonlyMap<string, Uint8Array> = new Map(),
): Promise<{ readonly bytes: Uint8Array<ArrayBuffer>; readonly inserted: PagesInserted } | null> {
  const none: PagesInserted = {
    names: new Map(),
    count: 0,
    copies: 0,
    blank: 0,
    fields: 0,
    marks: 0,
    lost: 0,
    files: { pages: 0, files: 0, renamed: 0, marks: 0, lost: 0 },
  };
  const pdf = await openWriter(stored, password);
  if (!pdf) return null;
  const own = pageNamesOf(pdf, new Map());
  const inserted = pick(own);
  if (inserted.length === 0) return { bytes: stored, inserted: none };
  const groups = await filePageGroups(inserted, files);
  const written = insertPages(pdf, own, inserted, groups);
  if (groups.length > 0)
    log(
      `[pdf] pages-inserted-files files=${written.files.files} pages=${written.files.pages} renamed=${written.files.renamed}`,
    );
  const { count, copies, blank, fields, marks, lost } = written;
  log(
    `[pdf] pages-inserted count=${count} copies=${copies} blank=${blank} fields=${fields} marks=${marks} lost=${lost}`,
  );
  // Appended where the file takes an addition: the stored file's bytes stand as they are, before the pages.
  const incremental = pdf.canSaveIncrementally() === null;
  const bytes = (await pdf.save({ incremental })) as Uint8Array<ArrayBuffer>;
  return { bytes, inserted: written };
}
