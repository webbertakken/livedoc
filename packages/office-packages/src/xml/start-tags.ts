// The start tags of an XML text, read without building a tree (docs/specs/020-import-export/office-packages.md): what a
// part names (a relationship's id, an entry's path, an author) is the value of an attribute.
const TAG = /<[A-Za-z_][^<>"']*(?:"[^"]*"[^<>"']*|'[^']*'[^<>"']*)*>/g;
const ATTRIBUTE = /\s([^\s=<>"']+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const REFERENCE = /&(?:#x([0-9a-fA-F]+)|#(\d+)|(amp|lt|gt|quot|apos));/g;
const NAMED: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

const codePoint = (code: number, written: string): string =>
  code <= 0x10ffff ? String.fromCodePoint(code) : written;

const valueOf = (written: string): string =>
  written.includes('&')
    ? written.replace(REFERENCE, (all, hex?: string, decimal?: string, name?: string) =>
        name ? NAMED[name]! : codePoint(hex ? parseInt(hex, 16) : Number(decimal), all),
      )
    : written;

const localOf = (qualified: string): string => qualified.slice(qualified.indexOf(':') + 1);

/** A start tag: its element's local name, and its attributes' values by their local names, entities resolved. */
export type StartTag = {
  readonly element: string;
  readonly attributes: readonly { readonly name: string; readonly value: string }[];
};

/** Every start tag in the text that has attributes, in order. */
export function* startTagsIn(xml: string): Generator<StartTag> {
  for (const [tag] of xml.matchAll(TAG)) {
    if (!tag.includes('=')) continue;
    yield {
      element: localOf(/^<([^\s/>]+)/.exec(tag)![1]!),
      attributes: [...tag.matchAll(ATTRIBUTE)].map(([, name, double, single]) => ({
        name: localOf(name!),
        value: valueOf(double ?? single ?? ''),
      })),
    };
  }
}
