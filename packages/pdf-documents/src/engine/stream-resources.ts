// The resources a content stream draws with, while it is written again (docs/specs/035-pdf-documents/
// redaction-and-protection.md "What applying does to the content"): what a name stands for, a name for what is drawn
// in another's place, and, once the content is written, only what it still names, so nothing taken off stays behind.
import { PdfDict, PdfName, PdfRef, type PDF, type PdfObject } from '@libpdf/core';
import { DEFAULT_SPACES, namesOf } from './borrowed-resources';
import { entriesOf } from './kept-resources';
import { resolved } from './page-content';

/** What stands in a cut thing's place is named so, before its number. */
const NAME = 'LdCut';

const isSame = (a: PdfObject | undefined, b: PdfObject): boolean =>
  a === b || (a instanceof PdfRef && b instanceof PdfRef && a.objectNumber === b.objectNumber);

export class StreamResources {
  readonly #pdf: PDF;
  readonly #own: PdfDict;
  readonly #added = new Map<string, Map<string, PdfObject>>();
  #count = 0;

  constructor(pdf: PDF, own: PdfDict) {
    this.#pdf = pdf;
    this.#own = own;
  }

  /** What a name stands for, as the resources hold it. */
  value(category: string, name: string): PdfObject | undefined {
    return (
      this.#added.get(category)?.get(name) ?? entriesOf(this.#pdf, this.#own, category)?.get(name)
    );
  }

  /** What a name stands for as a dictionary or a stream; null where it is neither. */
  dict(category: string, name: string): PdfDict | null {
    const read = resolved(this.#pdf, this.value(category, name));
    return read instanceof PdfDict ? read : null;
  }

  /** A name for `value`: `known` where it already stands for it. */
  named(category: string, value: PdfObject, known?: string): string {
    if (known !== undefined && isSame(this.value(category, known), value)) return known;
    const added = this.#added.get(category) ?? new Map<string, PdfObject>();
    this.#added.set(category, added);
    for (const [name, each] of added) if (isSame(each, value)) return name;
    let name: string;
    do name = `${NAME}${this.#count++}`;
    while (this.value(category, name) !== undefined);
    added.set(name, value);
    return name;
  }

  /** The resources with only what `content` names in them. */
  drawnBy(content: Uint8Array): PdfDict {
    const names = new Set([...namesOf(content), ...DEFAULT_SPACES]);
    const kept = new PdfDict();
    const categories = new Set([
      ...[...this.#own.keys()].map((key) => key.value),
      ...this.#added.keys(),
    ]);
    for (const category of categories) {
      const own = entriesOf(this.#pdf, this.#own, category);
      const added = this.#added.get(category);
      if (!own && !added) {
        // A list of procedure sets, which names nothing.
        const value = this.#own.get(category);
        if (value !== undefined) kept.set(category, value);
        continue;
      }
      const entries = new PdfDict();
      for (const [name, value] of own ?? []) if (names.has(name.value)) entries.set(name, value);
      for (const [name, value] of added ?? [])
        if (names.has(name)) entries.set(PdfName.of(name), value);
      if (entries.size > 0) kept.set(category, entries);
    }
    return kept;
  }
}
