// What leaves a page leaves the structure tree (ISO 32000-2, 14.7): the marked content and objects an element names, the
// element once nothing of it is left, and their entries in the parent tree. Shared by the pages deleted from a file
// (docs/specs/035-pdf-documents/organising-pages.md "In the file") and the annotations taken out of one
// (files-print-and-sync.md "Taken out of the file"). No walk by calls: a tree may be deeper than those go.
import { PdfArray, PdfDict, PdfNumber, type PDF, type PdfObject } from '@libpdf/core';
import { resolved } from './page-content';

export type StructureLeaving = {
  /** Whether what lies on a page leaves, the page as the tree names it. */
  readonly isPageGone: (page: PdfObject | undefined) => boolean;
  /** Whether an object the tree names leaves. */
  readonly isObjectGone: (object: PdfObject | undefined) => boolean;
  /** Whether an element is kept though nothing is left in it. */
  readonly staysEmpty?: (element: PdfDict) => boolean;
  /** The numbers the parent tree holds for pages that leave, and for objects that do. */
  readonly pageKeys: ReadonlySet<number>;
  readonly objectKeys: ReadonlySet<number>;
};

export type StructureLeft = {
  /** The elements that leave. */
  readonly gone: ReadonlySet<PdfDict>;
  /** The elements that stay and named an object that leaves. */
  readonly parted: ReadonlySet<PdfDict>;
  /** The elements kept though nothing is left in them. */
  readonly emptied: ReadonlySet<PdfDict>;
};

/** A structure element, and the page its content lies on where that says none. */
type Element = { readonly dict: PdfDict; readonly page: PdfObject | undefined };

const dictOf = (pdf: PDF, value: PdfObject | undefined): PdfDict | null => {
  const read = resolved(pdf, value);
  return read instanceof PdfDict ? read : null;
};

export const structureRoot = (pdf: PDF): PdfDict | null =>
  dictOf(pdf, pdf.getCatalog().get('StructTreeRoot'));

/** An element's kids, in the list it holds them in or alone. */
export function kidsOf(pdf: PDF, element: PdfDict): PdfObject[] {
  const kids = element.get('K');
  const list = resolved(pdf, kids);
  if (list instanceof PdfArray) return list.toArray();
  return kids === undefined ? [] : [kids];
}

/** Whether a kid is marked content or an object, not an element. */
const isContent = (kid: PdfDict): boolean => {
  const type = kid.getName('Type')?.value;
  return type === 'MCR' || type === 'OBJR' || (type === undefined && kid.has('MCID'));
};

/** Every element of the tree, one always before those in it. */
export function elementsOf(pdf: PDF, root: PdfDict): Element[] {
  const elements: Element[] = [];
  const seen = new Set<PdfDict>([root]);
  const waiting: Element[] = [{ dict: root, page: undefined }];
  while (waiting.length > 0) {
    const element = waiting.pop()!;
    elements.push(element);
    for (const kid of kidsOf(pdf, element.dict)) {
      const dict = dictOf(pdf, kid);
      if (!dict || seen.has(dict) || isContent(dict)) continue;
      seen.add(dict);
      waiting.push({ dict, page: dict.get('Pg') ?? element.page });
    }
  }
  return elements;
}

/** The number trees' nodes from `root`, each once. */
export function numberNodes(pdf: PDF, root: PdfObject | undefined): PdfDict[] {
  const seen = new Set<PdfDict>();
  const waiting = [root];
  while (waiting.length > 0) {
    const node = dictOf(pdf, waiting.pop());
    if (!node || seen.has(node)) continue;
    seen.add(node);
    const kids = resolved(pdf, node.get('Kids'));
    if (kids instanceof PdfArray) waiting.push(...kids);
  }
  return [...seen];
}

/** A page's entry in the parent tree is a list, an object's the element that names it. */
function leaveParentTree(
  pdf: PDF,
  root: PdfDict,
  { pageKeys, objectKeys }: StructureLeaving,
): void {
  if (pageKeys.size + objectKeys.size === 0) return;
  for (const node of numberNodes(pdf, root.get('ParentTree'))) {
    const pairs = resolved(pdf, node.get('Nums'));
    if (!(pairs instanceof PdfArray)) continue;
    for (let at = pairs.length - 2; at >= 0; at -= 2) {
      const key = resolved(pdf, pairs.at(at));
      if (!(key instanceof PdfNumber)) continue;
      const isList = resolved(pdf, pairs.at(at + 1)) instanceof PdfArray;
      if (!pageKeys.has(key.value) && !(objectKeys.has(key.value) && !isList)) continue;
      pairs.remove(at + 1);
      pairs.remove(at);
    }
  }
}

/** Takes what leaves out of the structure tree of `pdf`; nothing where it has none. */
export function leaveStructure(pdf: PDF, leaving: StructureLeaving): StructureLeft {
  const gone = new Set<PdfDict>();
  const parted = new Set<PdfDict>();
  const emptied = new Set<PdfDict>();
  const root = structureRoot(pdf);
  if (!root) return { gone, parted, emptied };
  // From the last to the first, so what is in an element is judged before it.
  for (const { dict: element, page } of elementsOf(pdf, root).toReversed()) {
    const kids = kidsOf(pdf, element);
    const left = kids.filter((kid) => {
      if (resolved(pdf, kid) instanceof PdfNumber) return !leaving.isPageGone(page);
      const dict = dictOf(pdf, kid);
      if (!dict) return true;
      if (!isContent(dict)) return !gone.has(dict);
      const isObject = dict.getName('Type')?.value === 'OBJR';
      if (isObject && leaving.isObjectGone(dict.get('Obj'))) {
        parted.add(element);
        return false;
      }
      return !leaving.isPageGone(dict.get('Pg') ?? page);
    });
    if (left.length === kids.length) continue;
    const isList = resolved(pdf, element.get('K')) instanceof PdfArray;
    if (isList) element.set('K', new PdfArray(left));
    else element.delete('K');
    if (left.length > 0) continue;
    parted.delete(element);
    if (element === root) continue;
    if (leaving.staysEmpty?.(element)) emptied.add(element);
    else gone.add(element);
  }
  leaveParentTree(pdf, root, leaving);
  return { gone, parted, emptied };
}
