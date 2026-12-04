// Flattening (docs/specs/035-pdf-documents/document-tools.md "Flattening"): marks, fields or both written into the
// page content, so they are no longer marks or fields. What is written is what the page shows: a hidden mark or field
// is removed, links stay links, and a mark's replies and pop-up note leave with it, never drawn. A choice of pages, and
// "Only what prints", leave everything else as it is. A full rewrite of a copy: the bytes handed in are never touched.
import { PdfArray, PdfDict, PdfRef, type PDF, type PdfObject } from '@libpdf/core';
import type { Flattened, FlattenOptions, FlattenTarget } from '../engine-contract';
import { holdList, nameOf } from './page-annotations';
import { PDF_MAX_TREE_DEPTH } from '../limits';
import { openWriter } from './writer';

/** An annotation's flag that it prints (ISO 32000-1, 12.5.3). */
const PRINTS = 4;

const dictOf = (pdf: PDF, entry: PdfObject | undefined): PdfDict | null => {
  const dict = entry instanceof PdfRef ? pdf.getObject(entry) : entry;
  return dict instanceof PdfDict ? dict : null;
};

const objectOf = (entry: PdfObject | undefined): number | null =>
  entry instanceof PdfRef ? entry.objectNumber : null;

/** Whether an annotation is left as it is: "Only what prints" asked, and it is set not to print. */
const quiet = (dict: PdfDict, onlyPrinting: boolean): boolean =>
  onlyPrinting && ((dict.getNumber('F')?.value ?? 0) & PRINTS) === 0;

/** Whether an annotation answers another (a reply or a state), not grouped with it. */
function answers(dict: PdfDict): number | null {
  const kind = dict.getName('RT')?.value;
  return kind === undefined || kind === 'R' ? objectOf(dict.get('IRT')) : null;
}

/** The pages asked for, by their place in the order; null where one is not there. */
function chosenPages(pdf: PDF, pages: readonly number[] | undefined) {
  const all = pdf.getPages();
  if (!pages) return all;
  if (pages.length === 0 || pages.some((at) => !Number.isInteger(at) || !all[at])) return null;
  return [...new Set(pages)].map((at) => all[at]!);
}

/**
 * Draws the marks of the pages chosen into their content: each reply to a mark drawn is taken off its page first, so
 * none is drawn, and a mark left as it is is set apart while the page is flattened, its replies with it.
 */
function flattenMarks(pdf: PDF, pages: ReturnType<typeof chosenPages> & {}, onlyPrinting: boolean) {
  let drawn = 0;
  const gone: string[] = [];
  for (const page of pages) {
    holdList(pdf, page);
    const list = page.dict.getArray('Annots');
    if (!list) continue;
    const entries = list.toArray();
    const apart = new Set(
      entries.filter((entry) => {
        const dict = dictOf(pdf, entry);
        return dict ? quiet(dict, onlyPrinting) : false;
      }),
    );
    const apartObjects = new Set([...apart].map(objectOf));
    const flattening: PdfObject[] = [];
    const kept: PdfObject[] = [];
    for (const entry of entries) {
      const dict = dictOf(pdf, entry);
      const to = dict ? answers(dict) : null;
      if (apart.has(entry) || (to !== null && apartObjects.has(to))) kept.push(entry);
      else if (to === null) flattening.push(entry);
    }
    page.dict.set('Annots', new PdfArray(flattening));
    drawn += page.flattenAnnotations();
    const left = page.dict.getArray('Annots')?.toArray() ?? [];
    page.dict.set('Annots', new PdfArray([...left, ...kept]));
    const stayed = new Set(left.map(objectOf));
    for (const entry of entries) {
      const name = kept.includes(entry) || stayed.has(objectOf(entry)) ? null : nameOf(pdf, entry);
      if (name) gone.push(name);
    }
  }
  return { drawn, gone };
}

/** A place a field shows: a widget, as its parent names it. */
type Place = { readonly entry: PdfObject; readonly dict: PdfDict };

/** Each place a field shows, its kids' included: the field itself where it has none. */
function placesOf(pdf: PDF, entry: PdfObject, depth = 0): Place[] {
  const dict = dictOf(pdf, entry);
  if (!dict) return [];
  const kids = dict.getArray('Kids')?.toArray() ?? [];
  if (kids.length === 0 || depth > PDF_MAX_TREE_DEPTH) return [{ entry, dict }];
  return kids.flatMap((kid) => placesOf(pdf, kid, depth + 1));
}

/**
 * Flattens the fields that show on the pages chosen alone, every place of theirs printing where only what prints is
 * asked; any other field stays a field. Answers how many were flattened.
 */
function flattenFields(
  pdf: PDF,
  pages: ReturnType<typeof chosenPages> & {},
  onlyPrinting: boolean,
) {
  const acroForm = pdf.getCatalog().getDict('AcroForm', (ref) => pdf.getObject(ref));
  const fields = acroForm?.getArray('Fields')?.toArray() ?? [];
  if (!acroForm || fields.length === 0) return 0;
  const chosen = new Set(pages.map((page) => page.ref.objectNumber));
  // Where each widget shows, by the page whose list holds it; else by the page it names.
  const pageOf = new Map<number, number>();
  for (const page of pdf.getPages())
    for (const entry of page.dict.getArray('Annots')?.toArray() ?? [])
      if (entry instanceof PdfRef) pageOf.set(entry.objectNumber, page.ref.objectNumber);
  const pageNamed = ({ entry, dict }: Place): number | null => {
    const own = objectOf(entry);
    return (own === null ? undefined : pageOf.get(own)) ?? objectOf(dict.get('P'));
  };
  const onChosen = (place: Place): boolean => chosen.has(pageNamed(place) ?? -1);
  const flattens = (entry: PdfObject): boolean => {
    const places = placesOf(pdf, entry);
    return (
      places.length > 0 &&
      places.every((place) => onChosen(place) && !quiet(place.dict, onlyPrinting))
    );
  };
  const flattening = fields.filter(flattens);
  const kept = fields.filter((field) => !flattening.includes(field));
  if (flattening.length === 0) return 0;
  // The form reads its fields when first asked: shown only those to flatten, it flattens them alone.
  const held = pdf.getCatalog().get('AcroForm');
  const needAppearances = acroForm.get('NeedAppearances');
  const sigFlags = acroForm.get('SigFlags');
  acroForm.set('Fields', new PdfArray(flattening));
  const form = pdf.getForm();
  const count = form?.getFields().length ?? 0;
  form?.flatten();
  acroForm.set('Fields', new PdfArray(kept));
  if (kept.length > 0) {
    // Flattening takes the form off the catalogue: the fields left are still a form.
    pdf.getCatalog().set('AcroForm', held ?? acroForm);
    if (needAppearances) acroForm.set('NeedAppearances', needAppearances);
    if (sigFlags) acroForm.set('SigFlags', sigFlags);
  }
  return count;
}

/**
 * `bytes` with `target` written into the page content, as a new file; null where the writer cannot read it or write
 * it, or a page asked for is not there. `marks` counts the marks drawn, `fields` the fields flattened.
 */
export async function flatten(
  bytes: Uint8Array,
  target: FlattenTarget,
  password: string | null,
  options: FlattenOptions = {},
): Promise<Flattened | null> {
  const pdf = await openWriter(bytes, password);
  if (!pdf) return null;
  try {
    const pages = chosenPages(pdf, options.pages);
    if (!pages) return null;
    const onlyPrinting = options.onlyPrinting ?? false;
    const fields = target === 'marks' ? 0 : flattenFields(pdf, pages, onlyPrinting);
    const marks = target === 'fields' ? null : flattenMarks(pdf, pages, onlyPrinting);
    return {
      bytes: (await pdf.save()) as Uint8Array<ArrayBuffer>,
      marks: marks?.drawn ?? 0,
      fields,
      markIds: marks?.gone ?? [],
    };
  } catch {
    return null;
  }
}
