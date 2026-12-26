// What resources name and nothing draws with (docs/specs/035-pdf-documents/redaction-and-protection.md "What each row
// reads and removes"): a form, a picture, a font or any other named in a list of resources by a name no content that
// draws with that list says. A list may be shared, and a form may draw with the list of what draws it, so a name is
// held to be used wherever any content that could mean it says it.
import { PdfDict, PdfStream, type PDF } from '@libpdf/core';
import { operationsOf } from './content-operations';
import type { ContentHeld } from './file-walk';
import { entriesOf } from './kept-resources';
import { contentStreamsOf, joinedContent } from './page-content';

const CATEGORIES = [
  ...['XObject', 'Pattern', 'Shading', 'ExtGState', 'Font', 'ColorSpace', 'Properties'],
] as const;
type Category = string;

/** What the names among an operator's operands name. */
const NAMED_BY: ReadonlyMap<string, readonly Category[]> = new Map([
  ['Do', ['XObject']],
  ['gs', ['ExtGState']],
  ['Tf', ['Font']],
  ['sh', ['Shading']],
  ...['cs', 'CS', 'ID'].map((word): [string, Category[]] => [word, ['ColorSpace']]),
  ...['sc', 'SC', 'scn', 'SCN'].map((word): [string, Category[]] => [word, ['Pattern']]),
  ...['BDC', 'DP'].map((word): [string, Category[]] => [word, ['Properties']]),
]);
const WORDS: ReadonlySet<string> = new Set(NAMED_BY.keys());
/** The spaces that stand in for the device's own, which no operator names. */
const STANDS_IN = /^Default(?:Gray|RGB|CMYK)$/;
/** Those that hold something to see or read, which are counted. */
const COUNTED: ReadonlySet<Category> = new Set(['XObject', 'Pattern']);

/** An entry of a list of resources nothing draws with. */
export type Undrawn = {
  readonly entries: PdfDict;
  readonly name: string;
  readonly isCounted: boolean;
  /** A page that draws with the list; null where none does. */
  readonly page: number | null;
};

type Names = Map<Category, Set<string>>;

/** The content a page or a stream holds; null where it cannot be read. */
export function contentOf(pdf: PDF, holder: PdfDict): Uint8Array | null {
  if (!(holder instanceof PdfStream)) return joinedContent(contentStreamsOf(pdf, holder));
  try {
    return holder.getDecodedData();
  } catch {
    return null;
  }
}

function addNames(names: Names, content: Uint8Array): void {
  for (const operation of operationsOf(content, WORDS))
    for (const category of NAMED_BY.get(operation.word)!) {
      const held = names.get(category) ?? new Set();
      names.set(category, held);
      for (const name of operation.names) held.add(name);
    }
}

/** Every entry of `resources` nothing draws with; none in a list some content that cannot be read draws with. */
export function undrawnIn(
  pdf: PDF,
  resources: ReadonlySet<PdfDict>,
  contents: readonly ContentHeld[],
): Undrawn[] {
  const names = new Map<PdfDict, Names>();
  const anywhere: Names = new Map();
  const unread = new Set<PdfDict | null>();
  const pages = new Map<PdfDict, number | null>();
  for (const { holder, resources: own, page } of contents) {
    const content = contentOf(pdf, holder);
    if (own && !pages.has(own)) pages.set(own, page);
    if (!content) {
      unread.add(own);
      continue;
    }
    const held = own ? (names.get(own) ?? new Map<Category, Set<string>>()) : anywhere;
    if (own) names.set(own, held);
    addNames(held, content);
  }
  // Content that says no resources and cannot be read may draw with any list.
  if (unread.has(null)) return [];
  return [...resources].flatMap((list) => {
    if (unread.has(list)) return [];
    const used = names.get(list);
    return CATEGORIES.flatMap((category) => {
      const entries = entriesOf(pdf, list, category);
      return [...(entries ?? [])].flatMap(([{ value: name }]) =>
        used?.get(category)?.has(name) ||
        anywhere.get(category)?.has(name) ||
        (category === 'ColorSpace' && STANDS_IN.test(name))
          ? []
          : [
              {
                ...{ entries: entries!, name, page: pages.get(list) ?? null },
                isCounted: COUNTED.has(category),
              },
            ],
      );
    });
  });
}
