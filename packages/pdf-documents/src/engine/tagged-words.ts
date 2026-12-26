// The words a structure tree says in content's place (ISO 32000-1, 14.7.4 and 14.9): a figure's alternative text, a
// span's actual text, an abbreviation's expansion. They speak for all of the content an element marks, so where part of
// it lay under a redaction they go, from the element and from every element it stands in, as the reader takes them where
// it removes text (docs/specs/035-pdf-documents/redaction-and-protection.md "What applying does to the content").
import { PdfArray, PdfDict, PdfNumber, type PDF, type PdfObject } from '@libpdf/core';
import { PDF_MAX_TREE_DEPTH } from '../limits';
import { resolved } from './page-content';

/** The entries that say content in words. */
export const CONTENT_WORDS = ['ActualText', 'Alt', 'E'] as const;

/** Marked content by the number its page or form has in the tree, then by its own. */
export type TaggedContent = ReadonlyMap<number, ReadonlySet<number>>;

/** The numbers a number tree holds a value for, of those asked. */
function valuesIn(
  pdf: PDF,
  root: PdfObject | undefined,
  asked: TaggedContent,
): Map<number, PdfObject> {
  const found = new Map<number, PdfObject>();
  const seen = new Set<PdfObject>();
  const waiting = [root];
  while (waiting.length > 0) {
    const node = resolved(pdf, waiting.pop());
    if (!(node instanceof PdfDict) || seen.has(node)) continue;
    seen.add(node);
    const kids = resolved(pdf, node.get('Kids'));
    if (kids instanceof PdfArray) waiting.push(...kids);
    const pairs = resolved(pdf, node.get('Nums'));
    if (!(pairs instanceof PdfArray)) continue;
    for (let at = 0; at + 1 < pairs.length; at += 2) {
      const number = resolved(pdf, pairs.at(at));
      if (number instanceof PdfNumber && asked.has(number.value))
        found.set(number.value, pairs.at(at + 1)!);
    }
  }
  return found;
}

/** Takes the words said for the marked content from its elements and all they stand in. */
export function removeTaggedWords(pdf: PDF, tagged: TaggedContent): void {
  if (tagged.size === 0) return;
  const tree = resolved(pdf, pdf.getCatalog().get('StructTreeRoot'));
  if (!(tree instanceof PdfDict)) return;
  for (const [key, value] of valuesIn(pdf, tree.get('ParentTree'), tagged)) {
    const elements = resolved(pdf, value);
    if (!(elements instanceof PdfArray)) continue;
    for (const number of tagged.get(key)!) {
      let element = resolved(pdf, elements.at(number));
      for (let depth = 0; element instanceof PdfDict && depth < PDF_MAX_TREE_DEPTH; depth += 1) {
        for (const entry of CONTENT_WORDS) element.delete(entry);
        element = resolved(pdf, element.get('P'));
      }
    }
  }
}
