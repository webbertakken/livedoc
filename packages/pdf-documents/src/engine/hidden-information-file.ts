// Remove hidden information in the file (docs/specs/035-pdf-documents/redaction-and-protection.md "What each row reads
// and removes"): the rows the writer reads, counted with their pages, and taken away from a copy that is then written
// whole. Most of them the walk over the file finds (file-walk.ts); marks, links, fields' values and actions, which a
// reader sees or uses, are read here. The rows drawn on pages are the page objects' (hidden-page-objects.ts);
// remove-hidden.ts runs all.
import {
  PdfArray,
  PdfBool,
  PdfDict,
  PdfName,
  PdfRef,
  PdfStream,
  PdfString,
  type PDF,
  type PdfObject,
} from '@libpdf/core';
import { FileSecurity } from '../file-security';
import type { HiddenFinding, HiddenKind } from '../hidden-information';
import { PDF_MAX_TREE_DEPTH } from '../limits';
import { takeFindings, walkFile, type FileWalk, type WalkFinding } from './file-walk';
import { withoutJpegAsides } from './jpeg-asides';
import { leftBehind } from './left-behind';
import { readSecurity } from './properties-tabs-file';
import { dropScripts, fieldsOf, treePairs } from './reduce-discards';

/** The rows this module reads. */
export type FileHiddenKind = Extract<
  HiddenKind,
  | 'metadata'
  | 'marks'
  | 'fieldValues'
  | 'embeddedFiles'
  | 'scripts'
  | 'earlierSaves'
  | 'privateData'
  | 'links'
  | 'otherData'
>;

/** Annotations no row of marks counts: fields, links, and the pop-ups of the marks that are counted. */
const NOT_MARKS: ReadonlySet<string> = new Set(['Widget', 'Link', 'Popup']);

const resolved = (pdf: PDF, value: PdfObject | undefined): PdfObject | undefined =>
  value instanceof PdfRef ? (pdf.getObject(value) ?? undefined) : value;

const dictOf = (pdf: PDF, value: PdfObject | undefined): PdfDict | null => {
  const read = resolved(pdf, value);
  return read instanceof PdfDict ? read : null;
};

const annotationsOf = (pdf: PDF, page: PdfDict): PdfDict[] => {
  const list = resolved(pdf, page.get('Annots'));
  return list instanceof PdfArray ? list.toArray().flatMap((each) => dictOf(pdf, each) ?? []) : [];
};

const subtypeOf = (annotation: PdfDict): string => annotation.getName('Subtype')?.value ?? '';

/** Counted on pages: how many each page holds, as a finding. */
export function onPages(perPage: readonly number[]): HiddenFinding {
  return {
    count: perPage.reduce((sum, count) => sum + count, 0),
    pages: perPage.flatMap((count, page) => (count > 0 ? [page] : [])),
  };
}

const counted = (count: number): HiddenFinding => ({ count, pages: [] });

/** Whether a field's value holds something: a string or a name other than Off, or a list with anything. */
function holdsValue(pdf: PDF, value: PdfObject | undefined): boolean {
  const read = resolved(pdf, value);
  if (read instanceof PdfString) return read.bytes.length > 0;
  if (read instanceof PdfName) return read.value !== 'Off' && read.value !== '';
  if (read instanceof PdfArray) return read.length > 0;
  return false;
}

/** How many things a finding of the walk holds: a list's items, a tree's pairs, or one. */
function sizeOf(pdf: PDF, { value, at }: WalkFinding): number {
  const held = resolved(pdf, value);
  if (held instanceof PdfArray) return Math.max(1, held.length);
  return at === 'EmbeddedFiles' && held instanceof PdfDict ? treePairs(pdf, held).length : 1;
}

/** What the walk found of a row, and on which pages. */
function walked(pdf: PDF, { findings }: FileWalk, row: HiddenKind): HiddenFinding {
  const own = findings.filter((finding) => finding.row === row);
  return {
    count: own.reduce((sum, finding) => sum + sizeOf(pdf, finding), 0),
    pages: pagesOf(own.map(({ page }) => page)),
  };
}

/** The pages named, each once, in order. */
export const pagesOf = (pages: Iterable<number | null>): number[] =>
  [...new Set(pages)].filter((page) => page !== null).toSorted((a, b) => a - b);

/** Two findings of one row as one. */
export const joined = (one: HiddenFinding, other: HiddenFinding): HiddenFinding => ({
  count: one.count + other.count,
  pages: pagesOf([...one.pages, ...other.pages]),
});

/** A JPEG as the file holds it, by itself or packed no other way; null for any other picture. */
const jpegOf = (picture: PdfObject): PdfStream | null => {
  if (!(picture instanceof PdfStream) || picture.getName('Subtype')?.value !== 'Image') return null;
  const filter = picture.get('Filter');
  const only = filter instanceof PdfArray && filter.length === 1 ? filter.at(0) : filter;
  return only instanceof PdfName && only.value === 'DCTDecode' ? picture : null;
};

/** The photographs that say something beside their picture, each with its bytes without that. */
function* photographsSaying({ seen }: FileWalk): Generator<[PdfStream, Uint8Array]> {
  for (const each of seen) {
    const jpeg = jpegOf(each);
    const bare = jpeg && withoutJpegAsides(jpeg.data);
    if (jpeg && bare !== jpeg.data) yield [jpeg, bare!];
  }
}

/** What the rows this module reads found in `pdf`, written as `bytes`, by the walk over it. */
export function findFileHidden(
  pdf: PDF,
  bytes: Uint8Array,
  walk: FileWalk = walkFile(pdf),
): Record<FileHiddenKind, HiddenFinding> {
  const catalog = pdf.getCatalog();
  const pages = pdf.getPages().map((page) => annotationsOf(pdf, page.dict));
  const info = dictOf(pdf, pdf.context.info.trailer.get('Info'));
  const infoEntries = info
    ? [...info].filter(([, value]) => {
        const read = resolved(pdf, value);
        return !(read instanceof PdfString) || read.bytes.length > 0;
      }).length
    : 0;
  const form = dictOf(pdf, catalog.get('AcroForm'));
  const values = fieldsOf(pdf).filter((field) => holdsValue(pdf, field.get('V'))).length;
  const security = readSecurity(pdf, false);
  const actions = [...security.wanted].reduce(
    (sum, [kind, count]) => (kind === 'script' ? sum : sum + count),
    0,
  );
  return {
    metadata: joined(
      counted(infoEntries + [...photographsSaying(walk)].length),
      walked(pdf, walk, 'metadata'),
    ),
    marks: onPages(pages.map((list) => list.filter((a) => !NOT_MARKS.has(subtypeOf(a))).length)),
    fieldValues: counted(values + (form?.has('XFA') ? 1 : 0)),
    embeddedFiles: joined(
      walked(pdf, walk, 'embeddedFiles'),
      onPages(pages.map((list) => list.filter((a) => subtypeOf(a) === 'FileAttachment').length)),
    ),
    scripts: counted(security.scripts + actions),
    earlierSaves: counted(leftBehind(pdf, bytes) + walk.loose.length),
    privateData: walked(pdf, walk, 'privateData'),
    otherData: walked(pdf, walk, 'otherData'),
    links: onPages(pages.map((list) => list.filter((a) => subtypeOf(a) === 'Link').length)),
  };
}

/** Takes away the annotations `drop` names from every page, with the pop-ups of those taken. */
function dropAnnotations(pdf: PDF, drop: (annotation: PdfDict) => boolean): void {
  for (const page of pdf.getPages()) {
    const list = resolved(pdf, page.dict.get('Annots'));
    if (!(list instanceof PdfArray)) continue;
    const gone = new Set<PdfDict>();
    for (const each of list.toArray()) {
      const dict = dictOf(pdf, each);
      if (dict && drop(dict)) gone.add(dict);
    }
    if (gone.size === 0) continue;
    const kept = list.toArray().filter((each) => {
      const dict = dictOf(pdf, each);
      if (!dict) return true;
      if (gone.has(dict)) return false;
      return !(subtypeOf(dict) === 'Popup' && gone.has(dictOf(pdf, dict.get('Parent'))!));
    });
    if (kept.length === 0) page.dict.delete('Annots');
    else page.dict.set('Annots', new PdfArray(kept));
  }
}

/** The information dictionary emptied but its title where kept. */
function dropMetadata(pdf: PDF, keepTitle: boolean): void {
  const info = dictOf(pdf, pdf.context.info.trailer.get('Info'));
  if (info)
    for (const [key] of [...info])
      if (!(keepTitle && key.value === 'Title')) info.delete(key.value);
}

/** Every value and default value emptied, each field's appearance drawn again empty, and the XFA taken away. */
function emptyFieldValues(pdf: PDF): void {
  for (const field of fieldsOf(pdf)) {
    field.delete('V');
    field.delete('DV');
    if (field.has('AS')) field.set('AS', PdfName.of('Off'));
  }
  const form = dictOf(pdf, pdf.getCatalog().get('AcroForm'));
  form?.delete('XFA');
  const fields = pdf.getForm();
  if (!fields) return;
  fields.reloadFields();
  try {
    // With no default left, each field is reset to empty and drawn again.
    fields.resetAll();
  } catch {
    // A form the writer cannot draw keeps no appearance: a reader draws its fields empty.
    for (const each of fields.getFields())
      for (const widget of each.getWidgets()) widget.dict.delete('AP');
    form?.set('NeedAppearances', PdfBool.TRUE);
  }
}

/** Every action LiveDoc never performs, and every script, taken away wherever the catalogue reaches one. */
function dropActions(pdf: PDF): void {
  dropScripts(pdf);
  const unfollowed = (value: PdfObject | undefined): boolean => {
    const action = dictOf(pdf, value);
    return action !== null && FileSecurity.wantedOf(action.getName('S')?.value ?? null) !== null;
  };
  const seen = new Set<string>();
  const stack: { value: PdfObject; depth: number }[] = [{ value: pdf.getCatalog(), depth: 0 }];
  while (stack.length > 0) {
    const { value, depth } = stack.pop()!;
    if (depth >= PDF_MAX_TREE_DEPTH) continue;
    if (value instanceof PdfRef) {
      const key = `${value.objectNumber} ${value.generation}`;
      const body = seen.has(key) ? null : pdf.getObject(value);
      seen.add(key);
      if (body) stack.push({ value: body, depth: 0 });
    } else if (value instanceof PdfArray)
      for (const each of value.toArray()) stack.push({ value: each, depth: depth + 1 });
    else if (value instanceof PdfDict) {
      value.delete('AA');
      if (unfollowed(value.get('A'))) value.delete('A');
      if (unfollowed(value.get('OpenAction'))) value.delete('OpenAction');
      // An action kept never leads on to one taken away.
      if (value.has('S') && unfollowed(value.get('Next'))) value.delete('Next');
      for (const [key, each] of value)
        if (key.value !== 'Parent') stack.push({ value: each, depth: depth + 1 });
    }
  }
}

/** Takes the rows `kinds` name away from `pdf`; marks are taken away here only where they are removed, not drawn. */
export function removeFileHidden(
  pdf: PDF,
  kinds: ReadonlySet<HiddenKind>,
  { marks, keepTitle }: { readonly marks: 'remove' | 'flatten'; readonly keepTitle: boolean },
): void {
  if (kinds.has('metadata')) dropMetadata(pdf, keepTitle);
  if (kinds.has('marks') && marks === 'remove')
    dropAnnotations(pdf, (annotation) => !NOT_MARKS.has(subtypeOf(annotation)));
  if (kinds.has('links')) dropAnnotations(pdf, (annotation) => subtypeOf(annotation) === 'Link');
  if (kinds.has('embeddedFiles'))
    dropAnnotations(pdf, (annotation) => subtypeOf(annotation) === 'FileAttachment');
  if (kinds.has('fieldValues')) emptyFieldValues(pdf);
  if (kinds.has('scripts')) dropActions(pdf);
  const walk = walkFile(pdf);
  takeFindings(walk.findings.filter(({ row }) => kinds.has(row)));
  if (kinds.has('metadata'))
    for (const [jpeg, bare] of photographsSaying(walk)) {
      const packed = ['Filter', 'DecodeParms'].map((key) => [key, jpeg.get(key)] as const);
      jpeg.setData(bare);
      for (const [key, value] of packed) if (value) jpeg.set(key, value);
    }
  // A program's pieces, all taken, leave a list of nothing.
  for (const owner of walkFile(pdf).seen)
    if (owner instanceof PdfDict && dictOf(pdf, owner.get('PieceInfo'))?.size === 0)
      owner.delete('PieceInfo');
}

/** Takes away every way back to what `pdf` leads to by no other: nothing of it is written then. */
export const dropLoose = (pdf: PDF): void => takeFindings(walkFile(pdf).loose);
