// Remove hidden information in the file (docs/specs/035-pdf-documents/redaction-and-protection.md "What each row reads
// and removes"): the rows the writer reads, counted with their pages, and taken away from a copy that is then written
// whole, so what an earlier save left and what nothing reaches go with it. The rows drawn on pages (layers, hidden
// text, cropped-off content, overlapping objects) are the page objects' (hidden-page-objects.ts).
import {
  PdfArray,
  PdfBool,
  PdfDict,
  PdfName,
  PdfRef,
  PdfString,
  type PDF,
  type PdfObject,
} from '@libpdf/core';
import { FileSecurity } from '../file-security';
import {
  HIDDEN_KINDS,
  HiddenInformation,
  type HiddenFinding,
  type HiddenFound,
  type HiddenKind,
  type HiddenRemoval,
  type HiddenRemoved,
} from '../hidden-information';
import { PDF_MAX_TREE_DEPTH } from '../limits';
import { flatten } from './flatten';
import { readSecurity } from './properties-tabs-file';
import {
  dropEmbeddedFiles,
  dropPrivateData,
  dropScripts,
  dropThumbnails,
  fieldsOf,
  treePairs,
} from './reduce-discards';
import { openWriter } from './writer';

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
>;

/** LiveDoc's own page-piece entry, which is no other program's private data. */
const OWN_PIECE = 'LiveDoc';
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
function onPages(perPage: readonly number[]): HiddenFinding {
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

/** How many updates were appended after the first save: an end-of-file marker each, two for a linearized file. */
function updatesAppended(pdf: PDF, bytes: Uint8Array): number {
  const marker = [37, 37, 69, 79, 70]; // %%EOF
  let found = 0;
  for (let at = 0; at + marker.length <= bytes.length; at += 1)
    if (marker.every((byte, step) => bytes[at + step] === byte)) found += 1;
  return Math.max(0, found - (pdf.isLinearized ? 2 : 1));
}

/** Other programs' private entries: page-piece dictionaries of the catalogue and the pages. */
function privateEntries(pdf: PDF): number {
  let entries = 0;
  for (const owner of [pdf.getCatalog(), ...pdf.getPages().map((page) => page.dict)]) {
    const pieces = dictOf(pdf, owner.get('PieceInfo'));
    if (pieces) for (const [key] of pieces) if (key.value !== OWN_PIECE) entries += 1;
  }
  return entries;
}

/** What the rows this module reads found in `pdf`, written as `bytes`. */
export function findFileHidden(pdf: PDF, bytes: Uint8Array): Record<FileHiddenKind, HiddenFinding> {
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
  const names = dictOf(pdf, catalog.get('Names'));
  const embedded = dictOf(pdf, names?.get('EmbeddedFiles'));
  const security = readSecurity(pdf, false);
  const actions = [...security.wanted].reduce(
    (sum, [kind, count]) => (kind === 'script' ? sum : sum + count),
    0,
  );
  return {
    metadata: counted(infoEntries + (catalog.has('Metadata') ? 1 : 0)),
    marks: onPages(pages.map((list) => list.filter((a) => !NOT_MARKS.has(subtypeOf(a))).length)),
    fieldValues: counted(values + (form?.has('XFA') ? 1 : 0)),
    embeddedFiles: {
      count:
        (embedded ? treePairs(pdf, embedded).length : 0) +
        pages.flat().filter((a) => subtypeOf(a) === 'FileAttachment').length,
      pages: onPages(
        pages.map((list) => list.filter((a) => subtypeOf(a) === 'FileAttachment').length),
      ).pages,
    },
    scripts: counted(security.scripts + actions),
    earlierSaves: counted(updatesAppended(pdf, bytes)),
    privateData: counted(
      pdf.getPages().filter((page) => page.dict.has('Thumb')).length + privateEntries(pdf),
    ),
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

/** The information dictionary emptied but its title where kept, and the XMP taken away. */
function dropMetadata(pdf: PDF, keepTitle: boolean): void {
  const info = dictOf(pdf, pdf.context.info.trailer.get('Info'));
  if (info)
    for (const [key] of [...info])
      if (!(keepTitle && key.value === 'Title')) info.delete(key.value);
  pdf.getCatalog().delete('Metadata');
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

/** Takes the rows `kinds` names away from `pdf`; marks are taken away here only where they are removed, not drawn. */
export function removeFileHidden(
  pdf: PDF,
  kinds: ReadonlySet<HiddenKind>,
  { marks, keepTitle }: { readonly marks: 'remove' | 'flatten'; readonly keepTitle: boolean },
): void {
  if (kinds.has('metadata')) dropMetadata(pdf, keepTitle);
  if (kinds.has('marks') && marks === 'remove')
    dropAnnotations(pdf, (annotation) => !NOT_MARKS.has(subtypeOf(annotation)));
  if (kinds.has('links')) dropAnnotations(pdf, (annotation) => subtypeOf(annotation) === 'Link');
  if (kinds.has('embeddedFiles')) {
    dropEmbeddedFiles(pdf);
    dropAnnotations(pdf, (annotation) => subtypeOf(annotation) === 'FileAttachment');
  }
  if (kinds.has('fieldValues')) emptyFieldValues(pdf);
  if (kinds.has('scripts')) dropActions(pdf);
  if (kinds.has('privateData')) {
    dropThumbnails(pdf);
    dropPrivateData(pdf);
  }
}

/** What the search found in `bytes` (a bake of the open file), opened with `password`; null where it cannot be read. */
export async function findHidden(
  bytes: Uint8Array,
  password: string | null,
): Promise<HiddenFound | null> {
  const pdf = await openWriter(bytes, password);
  return pdf ? { ...HiddenInformation.none(), ...findFileHidden(pdf, bytes) } : null;
}

/**
 * `bytes` (a bake of the open file) with the rows ticked taken away, written whole; null where it cannot be read or
 * written. Marks to flatten are drawn into the pages first, as Flattening draws them.
 */
export async function removeHidden(
  bytes: Uint8Array,
  removal: HiddenRemoval,
  password: string | null,
): Promise<HiddenRemoved | null> {
  const flattening = removal.kinds.has('marks') && removal.marks === 'flatten';
  const flat = flattening ? await flatten(bytes, 'marks', password) : null;
  const source = flattening ? flat?.bytes : bytes;
  const pdf = source ? await openWriter(source, password) : null;
  if (!pdf) return null;
  removeFileHidden(pdf, removal.kinds, removal);
  try {
    return {
      bytes: (await pdf.save()) as Uint8Array<ArrayBuffer>,
      kinds: HIDDEN_KINDS.filter(
        (kind) => removal.kinds.has(kind) || HiddenInformation.always(kind),
      ),
      flattened: flat?.markIds ?? [],
    };
  } catch {
    return null;
  }
}
