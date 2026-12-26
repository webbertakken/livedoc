// Hidden PDF layers in the file (docs/specs/035-pdf-documents/redaction-and-protection.md "What each row reads and
// removes"): the layers off in the file's default view, or off on a screen by their usage, and every membership of layers (an OCMD) that leaves its
// content off. Pictures, forms and marks whose own dictionary names a layer off are judged here; the page's content
// marked as in a layer is the reader's to find (hidden-page-objects.ts), so each layer or membership off is told so by
// `LAYER_OFF_KEY`, which the reader reads as a parameter of the content's mark, and which is taken out again before the
// file is written.
import {
  PdfArray,
  PdfBool,
  PdfDict,
  PdfName,
  PdfNumber,
  PdfRef,
  PdfStream,
  type PDF,
  type PdfObject,
} from '@libpdf/core';
import { PDF_MAX_TREE_DEPTH } from '../limits';
import { inherited } from './inherited';
import { reachedFrom } from './reached-objects';

/** The entry a layer or membership off carries while the reader judges the pages; never written into a file kept. */
export const LAYER_OFF_KEY = 'LiveDocOff';

/** What of the file is in a layer off, outside the pages' own content. */
export type LayersOff = {
  /** The layers off in the default view, and the memberships off that a page's content or its parts name. */
  readonly count: number;
  /** Each page's pictures, forms and marks whose own dictionary names a layer off, by the page's index. */
  readonly perPage: readonly number[];
};

const keyOf = (ref: PdfRef): string => `${ref.objectNumber} ${ref.generation}`;

const resolved = (pdf: PDF, value: PdfObject | undefined): PdfObject | undefined =>
  value instanceof PdfRef ? (pdf.getObject(value) ?? undefined) : value;

const dictOf = (pdf: PDF, value: PdfObject | undefined): PdfDict | null => {
  const read = resolved(pdf, value);
  return read instanceof PdfDict ? read : null;
};

/** A list, or the one item a list may stand for, as written: a reference stays one, for a layer is known by it. */
const listOf = (pdf: PDF, value: PdfObject | undefined): PdfObject[] => {
  const read = resolved(pdf, value);
  if (read instanceof PdfArray) return read.toArray();
  return value === undefined ? [] : [value];
};

/** Judges whether optional content is off, by the layers off in the default view. */
class LayerJudge {
  private readonly pdf: PDF;
  private readonly off: ReadonlySet<string>;
  /** The layers off in the default view. */
  readonly layersOff: readonly PdfRef[];
  /** The memberships judged off, so each is counted once. */
  readonly membershipsOff = new Set<PdfDict>();

  constructor(pdf: PDF, layersOff: readonly PdfRef[]) {
    this.pdf = pdf;
    this.layersOff = layersOff;
    this.off = new Set(layersOff.map(keyOf));
  }

  /** Whether a layer, by its reference, is off. */
  private layerOff(value: PdfObject | undefined): boolean {
    return value instanceof PdfRef && this.off.has(keyOf(value));
  }

  /** ISO 32000-2, 8.11.2.2: a visibility expression, an operator and its operands, each a layer or an expression. */
  private expressionOff(value: PdfObject | undefined, depth: number): boolean {
    if (depth >= PDF_MAX_TREE_DEPTH) return false;
    const read = resolved(this.pdf, value);
    if (!(read instanceof PdfArray)) return this.layerOff(value);
    const [operator, ...operands] = read.toArray();
    const offs = operands.map((each) => this.expressionOff(each, depth + 1));
    const name = operator instanceof PdfName ? operator.value : '';
    if (name === 'Not') return !offs[0];
    if (name === 'And') return offs.some(Boolean);
    if (name === 'Or') return offs.length > 0 && offs.every(Boolean);
    return false;
  }

  /** Whether content marked as in `value` (a layer, or a membership of layers) is off. */
  isOff(value: PdfObject | undefined): boolean {
    const dict = dictOf(this.pdf, value);
    if (!dict) return false;
    const type = dict.getName('Type')?.value;
    if (type === 'OCG') return this.layerOff(value);
    if (type !== 'OCMD') return false;
    const off = dict.has('VE')
      ? this.expressionOff(dict.get('VE'), 0)
      : this.policyOff(dict.getName('P')?.value ?? 'AnyOn', listOf(this.pdf, dict.get('OCGs')));
    if (off) this.membershipsOff.add(dict);
    return off;
  }

  /** A membership's policy over its layers; one that names none leaves its content on. */
  private policyOff(policy: string, layers: readonly PdfObject[]): boolean {
    if (layers.length === 0) return false;
    const offs = layers.map((layer) => this.layerOff(layer));
    if (policy === 'AllOn') return offs.some(Boolean);
    if (policy === 'AnyOff') return offs.every((off) => !off);
    if (policy === 'AllOff') return offs.some((off) => !off);
    return offs.every(Boolean);
  }
}

/** ISO 32000-2, 8.11.4.4: whether a layer's usage says it is off on a screen, which readers go by of themselves. */
const isOffOnScreen = (pdf: PDF, layer: PdfRef): boolean => {
  const usage = dictOf(pdf, dictOf(pdf, layer)?.get('Usage'));
  return dictOf(pdf, usage?.get('View'))?.getName('ViewState')?.value === 'OFF';
};

const judgeOf = (pdf: PDF): LayerJudge =>
  new LayerJudge(
    pdf,
    pdf
      .getLayers()
      .filter((layer) => !layer.visible || isOffOnScreen(pdf, layer.ref))
      .map((layer) => layer.ref),
  );

/** Entries that lead from what a page draws to what others do. */
const OUTWARDS: ReadonlySet<string> = new Set(['Parent', 'P', 'Popup', 'IRT', 'Dest', 'A', 'AA']);

/** The lists of resources each page draws with, its forms', patterns' and marks' among them, each once. */
function eachPage(
  pdf: PDF,
  visit: (index: number, page: PdfDict, resources: readonly PdfDict[]) => void,
): void {
  const seen = new Set<PdfObject>();
  pdf.getPages().forEach(({ dict: page }, index) => {
    const resources: PdfDict[] = [];
    const into = (value: PdfObject, key: string | null) =>
      !(key !== null && OUTWARDS.has(key)) && !seen.has(resolved(pdf, value) ?? value);
    for (const root of [inherited(pdf, page, 'Resources'), page.get('Annots')])
      for (const value of reachedFrom(pdf, root, into)) {
        seen.add(value);
        if (value instanceof PdfDict && (value.has('XObject') || value.has('Properties')))
          resources.push(value);
      }
    visit(index, page, resources);
  });
}

const annotationsOf = (pdf: PDF, page: PdfDict): PdfDict[] =>
  listOf(pdf, page.get('Annots')).flatMap((each) => dictOf(pdf, each) ?? []);

/**
 * Tells each layer and membership off so (`LAYER_OFF_KEY`), and counts what is in one outside the pages' content;
 * where `drop`, takes that away: a picture or form drawn empty, a mark removed.
 */
export function markLayersOff(pdf: PDF, drop = false): LayersOff {
  const judge = judgeOf(pdf);
  for (const ref of judge.layersOff) dictOf(pdf, ref)?.set(LAYER_OFF_KEY, PdfBool.TRUE);
  const perPage: number[] = [];
  let empty: PdfRef | null = null;
  eachPage(pdf, (index, page, resources) => {
    let found = 0;
    for (const list of resources) {
      for (const [, value] of dictOf(pdf, list.get('Properties')) ?? [])
        if (judge.isOff(value)) dictOf(pdf, value)!.set(LAYER_OFF_KEY, PdfBool.TRUE);
      const xobjects = dictOf(pdf, list.get('XObject'));
      for (const [name, value] of [...(xobjects ?? [])]) {
        const xobject = resolved(pdf, value);
        if (!(xobject instanceof PdfStream) || !judge.isOff(xobject.get('OC'))) continue;
        found += 1;
        dictOf(pdf, xobject.get('OC'))!.set(LAYER_OFF_KEY, PdfBool.TRUE);
        if (!drop) continue;
        // `Do` still names it: it draws nothing now, whatever it was.
        empty ??= pdf.register(
          PdfStream.fromDict(
            {
              Type: PdfName.of('XObject'),
              Subtype: PdfName.of('Form'),
              BBox: new PdfArray([0, 0, 0, 0].map((n) => PdfNumber.of(n))),
            },
            new Uint8Array(0),
          ),
        );
        xobjects!.set(name.value, empty);
      }
    }
    const marks = annotationsOf(pdf, page);
    const off = marks.filter((mark) => judge.isOff(mark.get('OC')));
    found += off.length;
    if (drop && off.length > 0) {
      const kept = listOf(pdf, page.get('Annots')).filter(
        (each) => !off.includes(dictOf(pdf, each)!),
      );
      if (kept.length === 0) page.delete('Annots');
      else page.set('Annots', new PdfArray(kept));
    }
    perPage[index] = found;
  });
  return { count: judge.layersOff.length + judge.membershipsOff.size, perPage };
}

/** Takes `LAYER_OFF_KEY` out of every layer and membership the pages name. */
export function unmarkLayersOff(pdf: PDF): void {
  for (const value of reachedFrom(pdf, pdf.getCatalog()))
    if (value instanceof PdfDict) value.delete(LAYER_OFF_KEY);
}

/** Takes every layer's marking away: what is still there is the pages' own content. */
export function flattenLayers(pdf: PDF): void {
  unmarkLayersOff(pdf);
  pdf.flattenLayers();
  // What names a layer still, deeper than the writer looks, would keep it and its name.
  for (const value of reachedFrom(pdf, pdf.getCatalog())) {
    if (!(value instanceof PdfDict)) continue;
    if (isLayer(pdf, value.get('OC'))) value.delete('OC');
    const properties = dictOf(pdf, value.get('Properties'));
    for (const [name, each] of [...(properties ?? [])])
      if (isLayer(pdf, each)) properties!.delete(name.value);
  }
}

const LAYER_TYPES: ReadonlySet<string> = new Set(['OCG', 'OCMD']);
const isLayer = (pdf: PDF, value: PdfObject | undefined): boolean =>
  LAYER_TYPES.has(dictOf(pdf, value)?.getName('Type')?.value ?? '');
