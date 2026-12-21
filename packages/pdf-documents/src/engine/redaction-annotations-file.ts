// What applying redactions removes that the reader's apply leaves (docs/specs/035-pdf-documents/redaction-and-protection.md
// "What applying does to the content"): every annotation whose box meets a `Redact`'s boxes, a mark, a link or a
// field's widget, with the replies and pop-ups that answer it; a widget's field loses its value, and goes where no
// widget of it is left. The `Redact`s themselves stay, for the reader to apply. Read and written with the writer.
import { PdfArray, PdfDict, PdfNumber, PdfRef, type PDF, type PdfObject } from '@libpdf/core';
import { Mark, type Box, type Quad } from '../mark';
import { PDF_MAX_TREE_DEPTH } from '../limits';
import { nameOf } from './page-annotations';

/** A page holding a `Redact`: the boxes they cover, and how many there are. */
export type RedactionPage = { readonly boxes: readonly Box[]; readonly marks: number };

/** The pages holding a `Redact`, by their place. */
export type RedactionPages = ReadonlyMap<number, RedactionPage>;

const dictOf = (pdf: PDF, entry: PdfObject | undefined): PdfDict | null => {
  const dict = entry instanceof PdfRef ? pdf.getObject(entry) : entry;
  return dict instanceof PdfDict ? dict : null;
};

const objectOf = (entry: PdfObject | undefined): number | null =>
  entry instanceof PdfRef ? entry.objectNumber : null;

const numbersOf = (pdf: PDF, dict: PdfDict, key: string): number[] =>
  (dict.getArray(key, (ref) => pdf.getObject(ref))?.toArray() ?? []).map((n) =>
    n instanceof PdfNumber ? n.value : Number.NaN,
  );

/** An annotation's `Rect` upright; null where it has none a reader could place. */
function rectOf(pdf: PDF, dict: PdfDict): Box | null {
  const [x1, y1, x2, y2] = numbersOf(pdf, dict, 'Rect');
  if (![x1, y1, x2, y2].every(Number.isFinite)) return null;
  return [Math.min(x1!, x2!), Math.min(y1!, y2!), Math.max(x1!, x2!), Math.max(y1!, y2!)];
}

/** A `Redact`'s boxes: each of its `QuadPoints`' bounds, or its `Rect` where it has none (as it reads back). */
function redactBoxes(pdf: PDF, dict: PdfDict): Box[] {
  const points = numbersOf(pdf, dict, 'QuadPoints');
  if (points.length >= 8 && points.length % 8 === 0 && points.every(Number.isFinite))
    return Array.from({ length: points.length / 8 }, (_, at) =>
      Mark.quadBounds(points.slice(at * 8, at * 8 + 8) as unknown as Quad),
    );
  const rect = rectOf(pdf, dict);
  return rect ? [rect] : [];
}

/** Whether two boxes share any area. */
const meets = (a: Box, b: Box): boolean => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

const isRedact = (dict: PdfDict): boolean => dict.getName('Subtype')?.value === 'Redact';

/** The entries of a page's list that leave with a redaction: under one, or answering one that leaves. */
function leaving(pdf: PDF, entries: readonly PdfObject[], boxes: readonly Box[]): Set<PdfObject> {
  const gone = new Set<PdfObject>();
  const goneObjects = new Set<number>();
  const redacts = new Set<number>();
  for (const entry of entries) {
    const dict = dictOf(pdf, entry);
    if (!dict) continue;
    if (isRedact(dict)) {
      const own = objectOf(entry);
      if (own !== null) redacts.add(own);
      continue;
    }
    const rect = rectOf(pdf, dict);
    if (rect && boxes.some((box) => meets(rect, box))) {
      gone.add(entry);
      const own = objectOf(entry);
      if (own !== null) goneObjects.add(own);
    }
  }
  // A reply, a state or a pop-up answers what leaves, a `Redact`'s pop-up the `Redact`: each round may add more.
  for (let added = true; added;) {
    added = false;
    for (const entry of entries) {
      const dict = dictOf(pdf, entry);
      if (!dict || gone.has(entry) || isRedact(dict)) continue;
      const to = objectOf(dict.get('IRT')) ?? objectOf(dict.get('Parent'));
      if (to === null || !(goneObjects.has(to) || redacts.has(to))) continue;
      if (dict.getName('Subtype')?.value === 'Widget') continue;
      gone.add(entry);
      const own = objectOf(entry);
      if (own !== null) goneObjects.add(own);
      added = true;
    }
  }
  return gone;
}

/** `list` without `entry`; whether it held it. */
function without(list: PdfArray, entry: PdfObject): PdfObject[] {
  const own = objectOf(entry);
  return list
    .toArray()
    .filter((each) => each !== entry && (own === null || objectOf(each) !== own));
}

/**
 * A widget leaving: its field and every field above it lose `V`; a widget that is its own field leaves the form, and a
 * field left with no widget leaves its parent's `Kids` or the form's `Fields`. Its fellow widgets lose their
 * appearance, which still shows the value.
 */
function widgetLeaves(pdf: PDF, entry: PdfObject, widget: PdfDict): void {
  const acroForm = pdf.getCatalog().getDict('AcroForm', (ref) => pdf.getObject(ref));
  const parentEntry = widget.get('Parent');
  const parent = dictOf(pdf, parentEntry);
  const merged = !parent || widget.has('T');
  const field = merged ? widget : parent;
  for (let at: PdfDict | null = field, depth = 0; at && depth <= PDF_MAX_TREE_DEPTH; depth += 1) {
    at.delete('V');
    at = dictOf(pdf, at.get('Parent'));
  }
  let leavingEntry: PdfObject | undefined = entry;
  let leavingFrom: PdfDict | null = merged ? parent : field;
  if (!merged && field) {
    const kids = field.getArray('Kids', (ref) => pdf.getObject(ref));
    const left = kids ? without(kids, entry) : [];
    field.set('Kids', new PdfArray(left));
    for (const kid of left) dictOf(pdf, kid)?.delete('AP');
    if (left.length > 0) return;
    leavingEntry = parentEntry;
    leavingFrom = dictOf(pdf, field.get('Parent'));
  }
  if (!leavingEntry) return;
  if (leavingFrom) {
    const kids = leavingFrom.getArray('Kids', (ref) => pdf.getObject(ref));
    if (kids) leavingFrom.set('Kids', new PdfArray(without(kids, leavingEntry)));
    return;
  }
  const fields = acroForm?.getArray('Fields', (ref) => pdf.getObject(ref));
  if (acroForm && fields) acroForm.set('Fields', new PdfArray(without(fields, leavingEntry)));
}

/**
 * Takes off every page of `pdf` what leaves with its redactions, and answers the pages holding a `Redact` with the
 * boxes they cover, how many `Redact`s there are, and every mark that leaves the file, a `Redact` too, by its name.
 */
export function clearUnderRedactions(pdf: PDF): {
  readonly pages: RedactionPages;
  readonly count: number;
  readonly markIds: readonly string[];
} {
  const pages = new Map<number, RedactionPage>();
  const markIds: string[] = [];
  let count = 0;
  pdf.getPages().forEach((page, at) => {
    const list = page.dict.getArray('Annots', (ref) => pdf.getObject(ref));
    if (!list) return;
    const entries = list.toArray();
    const redactEntries = entries.filter((entry) => {
      const dict = dictOf(pdf, entry);
      return dict !== null && isRedact(dict);
    });
    const redacts = redactEntries.map((entry) => dictOf(pdf, entry)!);
    if (redacts.length === 0) return;
    const boxes = redacts.flatMap((dict) => redactBoxes(pdf, dict));
    count += redacts.length;
    pages.set(at, { boxes, marks: redacts.length });
    const gone = leaving(pdf, entries, boxes);
    for (const entry of [...redactEntries, ...gone]) {
      const name = nameOf(pdf, entry);
      if (name) markIds.push(name);
    }
    if (gone.size === 0) return;
    for (const entry of gone) {
      const dict = dictOf(pdf, entry);
      if (dict?.getName('Subtype')?.value === 'Widget') widgetLeaves(pdf, entry, dict);
    }
    page.dict.set('Annots', new PdfArray(entries.filter((entry) => !gone.has(entry))));
  });
  return { pages, count, markIds };
}
