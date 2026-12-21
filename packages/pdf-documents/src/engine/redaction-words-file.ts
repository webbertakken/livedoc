// The words a redaction removed, taken out of where else the file holds them (docs/specs/035-pdf-documents/
// redaction-and-protection.md "What applying does to the content"): every bookmark's title, and every structure
// element's alternative text, actual text and expansion. Each phrase is the text that lay under one box, taken out
// wherever it appears. Read and written with the writer.
import { PdfArray, PdfDict, PdfRef, PdfString, type PDF, type PdfObject } from '@libpdf/core';
import { PDF_MAX_TREE_DEPTH } from '../limits';

/** A structure element's entries that say its content in words. */
const ELEMENT_WORDS = ['Alt', 'ActualText', 'E'] as const;

/** `text` with every phrase taken out. */
const without = (text: string, phrases: readonly string[]): string =>
  phrases.reduce((left, phrase) => left.split(phrase).join(''), text);

/** Takes the phrases out of `dict`'s string entries `keys`; answers whether any changed. */
function scrub(dict: PdfDict, keys: readonly string[], phrases: readonly string[]): boolean {
  let changed = false;
  for (const key of keys) {
    const text = dict.getString(key)?.asString();
    if (text === undefined) continue;
    const left = without(text, phrases);
    if (left === text) continue;
    dict.set(key, PdfString.fromString(left));
    changed = true;
  }
  return changed;
}

const resolved = (pdf: PDF, entry: PdfObject | undefined): PdfObject | undefined =>
  entry instanceof PdfRef ? (pdf.getObject(entry) ?? undefined) : entry;

/** Every dictionary reached from `root` through `next` keys, each once, no deeper than the most. */
function reached(
  pdf: PDF,
  root: PdfObject | undefined,
  next: (dict: PdfDict) => PdfObject[],
): PdfDict[] {
  const seen = new Set<PdfObject>();
  const found: PdfDict[] = [];
  const walk = (entry: PdfObject | undefined, depth: number) => {
    if (!entry || depth > PDF_MAX_TREE_DEPTH || seen.has(entry)) return;
    seen.add(entry);
    const value = resolved(pdf, entry);
    if (value instanceof PdfArray) {
      for (const each of value.toArray()) walk(each, depth + 1);
      return;
    }
    if (!(value instanceof PdfDict)) return;
    found.push(value);
    for (const each of next(value)) walk(each, depth + 1);
  };
  walk(root, 0);
  return found;
}

/** Takes the phrases out of the bookmarks and the structure tree of `pdf`; answers how many entries changed. */
export function removeRedactedWords(pdf: PDF, phrases: readonly string[]): number {
  if (phrases.length === 0) return 0;
  const catalog = pdf.getCatalog();
  const outline = resolved(pdf, catalog.get('Outlines'));
  const bookmarks =
    outline instanceof PdfDict
      ? reached(pdf, outline.get('First'), (dict) =>
          [dict.get('First'), dict.get('Next')].filter((each): each is PdfObject => !!each),
        )
      : [];
  const structure = resolved(pdf, catalog.get('StructTreeRoot'));
  const elements =
    structure instanceof PdfDict
      ? reached(pdf, structure.get('K'), (dict) => {
          const kids = dict.get('K');
          return kids ? [kids] : [];
        })
      : [];
  return (
    bookmarks.filter((dict) => scrub(dict, ['Title'], phrases)).length +
    elements.filter((dict) => scrub(dict, ELEMENT_WORDS, phrases)).length
  );
}
