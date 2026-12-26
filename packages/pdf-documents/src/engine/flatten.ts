// Flattening (docs/specs/035-pdf-documents/document-tools.md "Flattening"): marks, fields or both written into the
// page content, so they are no longer marks or fields. What is written is what the page shows: a hidden mark or field
// is removed, links stay links, and a mark's replies and pop-up note leave with it, never drawn. A choice of pages, and
// "Only what prints", leave everything else as it is. A full rewrite of a copy: the bytes handed in are never touched.
import {
  PdfArray,
  PdfDict,
  PdfName,
  PdfRef,
  type PDF,
  type PdfObject,
  type PDFPage,
} from '@libpdf/core';
import { COMMENTS_LEFT, type CommentsLeft } from '../comments-taken';
import type { Flattened, FlattenOptions, FlattenTarget } from '../engine-contract';
import { PDF_MAX_TREE_DEPTH } from '../limits';
import { isMarkup, isReply } from './comment-entries';
import { holdList, nameOf } from './page-annotations';
import { isRedact } from './redaction-annotations-file';
import { annotationsHeld, takeOutAnnotations, unlistedMarks } from './take-out-annotations';
import { TakenWords } from './taken-words';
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

/** The pages asked for, by their place in the order; null where one is not there. */
function chosenPages(pdf: PDF, pages: readonly number[] | undefined) {
  const all = pdf.getPages();
  if (!pages) return all;
  if (pages.length === 0 || pages.some((at) => !Number.isInteger(at) || !all[at])) return null;
  return [...new Set(pages)].map((at) => all[at]!);
}

/**
 * Each entry of a page's list as an object of its own: one written in the list itself the writer draws and then leaves
 * where it was.
 */
function holdEach(pdf: PDF, page: PDFPage): PdfObject[] {
  holdList(pdf, page);
  const entries = (page.dict.getArray('Annots')?.toArray() ?? []).map((entry) =>
    entry instanceof PdfDict ? pdf.register(entry) : entry,
  );
  if (entries.length > 0) page.dict.set('Annots', new PdfArray(entries));
  return entries;
}

/** Draws `entries`, the page's marks, into its content; one of a kind the writer does not know, by its look. */
function drawMarks(pdf: PDF, page: PDFPage, entries: readonly PdfObject[]): number {
  page.dict.set('Annots', new PdfArray([...entries]));
  const drawn = page.flattenAnnotations();
  const undrawn = (page.dict.getArray('Annots')?.toArray() ?? []).flatMap((entry) => {
    const dict = dictOf(pdf, entry);
    return dict && isMarkup(dict) && dict.has('AP') ? [dict] : [];
  });
  if (undrawn.length === 0) return drawn;
  for (const dict of undrawn) dict.set('Subtype', PdfName.of('Stamp'));
  return drawn + page.flattenAnnotations();
}

/**
 * Draws the marks of the pages chosen into their content: each reply to a mark drawn is taken off its page first, so
 * none is drawn, and a mark left as it is is set apart while the page is flattened, its replies with it, a redaction not
 * yet applied among them: drawn, it would cover what it was to remove. Every mark drawn, and every one that shows
 * nothing, is then taken out of the file.
 */
function flattenMarks(
  pdf: PDF,
  pages: readonly PDFPage[],
  onlyPrinting: boolean,
  words: TakenWords,
) {
  let drawn = 0;
  const leaving = new Set<PdfDict>();
  const listed: { readonly name: string | null; readonly dict: PdfDict }[] = [];
  for (const page of pages) {
    const entries = holdEach(pdf, page);
    const dicts = new Map(
      entries.flatMap((entry) => {
        const dict = dictOf(pdf, entry);
        return dict ? [[entry, dict] as const] : [];
      }),
    );
    const apart = new Set(
      [...dicts.values()].filter((dict) => isRedact(dict) || quiet(dict, onlyPrinting)),
    );
    const answersApart = (dict: PdfDict) =>
      isReply(dict) && apart.has(dictOf(pdf, dict.get('IRT'))!);
    const marks = [...dicts].filter(([, dict]) => isMarkup(dict));
    const flattening = marks.filter(([, dict]) => !apart.has(dict) && !answersApart(dict));
    for (const [entry, dict] of marks) listed.push({ name: nameOf(pdf, entry), dict });
    for (const [, dict] of flattening) leaving.add(dict);
    drawn += drawMarks(
      pdf,
      page,
      flattening.flatMap(([entry, dict]) => (isReply(dict) ? [] : [entry])),
    );
    page.dict.set('Annots', new PdfArray(entries));
  }
  const held = annotationsHeld(pdf);
  for (const dict of unlistedMarks(held)) leaving.add(dict);
  const gone = takeOutAnnotations(pdf, leaving, { held, words });
  return {
    drawn,
    gone: listed.flatMap(({ name, dict }) => (name && gone.has(dict) ? [name] : [])),
  };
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

/** A field, the fields in it and its widgets. */
function fieldNodes(pdf: PDF, entry: PdfObject): PdfDict[] {
  const nodes = new Set<PdfDict>();
  const waiting: (PdfObject | undefined)[] = [entry];
  while (waiting.length > 0) {
    const node = dictOf(pdf, waiting.pop());
    if (!node || nodes.has(node)) continue;
    nodes.add(node);
    waiting.push(...(node.getArray('Kids', (ref) => pdf.getObject(ref))?.toArray() ?? []));
  }
  return [...nodes];
}

/**
 * Flattens the fields that show on the pages chosen alone, every place of theirs printing where only what prints is
 * asked; any other field stays a field. Answers how many were flattened.
 */
function flattenFields(pdf: PDF, pages: readonly PDFPage[], onlyPrinting: boolean) {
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
  const nodes = flattening.flatMap((field) => fieldNodes(pdf, field));
  form?.flatten();
  acroForm.set('Fields', new PdfArray(kept));
  if (kept.length > 0) {
    // Flattening takes the form off the catalogue: the fields left are still a form.
    pdf.getCatalog().set('AcroForm', held ?? acroForm);
    if (needAppearances) acroForm.set('NeedAppearances', needAppearances);
    if (sigFlags) acroForm.set('SigFlags', sigFlags);
  }
  // A tag or an action still names them, and what they held.
  takeOutAnnotations(pdf, nodes);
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
): Promise<Flattened | CommentsLeft | null> {
  const pdf = await openWriter(bytes, password);
  if (!pdf) return null;
  try {
    const pages = chosenPages(pdf, options.pages);
    if (!pages) return null;
    const onlyPrinting = options.onlyPrinting ?? false;
    const words = new TakenWords(pdf);
    const fields = target === 'marks' ? 0 : flattenFields(pdf, pages, onlyPrinting);
    const marks = target === 'fields' ? null : flattenMarks(pdf, pages, onlyPrinting, words);
    const written = await words.saved(password);
    if (written === null || written === COMMENTS_LEFT) return written;
    return {
      bytes: written,
      marks: marks?.drawn ?? 0,
      fields,
      markIds: marks?.gone ?? [],
    };
  } catch {
    return null;
  }
}
