// What a page lends (ISO 32000-1, 7.8.3): a form, a tiling pattern, a soft mask or a Type 3 font that names no
// resources of its own draws from those of the page it stands on, so what is done to the page's reaches into it
// (docs/specs/035-pdf-documents/saving.md "A page written anew"; organising-pages.md "Scaling a page's content"). Each
// is given a copy that names what it draws with, and nothing else: what a page no longer draws is held by no copy. One
// that draws with nothing of the page's is left as it is.
import { PdfDict, PdfRef, PdfStream, type PDF, type PdfObject } from '@libpdf/core';
import { ContentScanner } from './content-scanner';
import { resolved } from './page-content';

/** Something drawn from a page's resources: the content it draws, and its copy with resources of its own. */
type Borrower = {
  readonly contents: readonly PdfStream[];
  readonly given: (resources: PdfDict) => PdfDict;
};

/** One entry of a page's resources, as a borrower names it. */
type Lent = { readonly category: string; readonly name: string; readonly value: PdfObject };

/** The colour spaces that stand in for a device's without being named (ISO 32000-1, 8.6.5.6). */
export const DEFAULT_SPACES = ['DefaultGray', 'DefaultRGB', 'DefaultCMYK'] as const;

/** A copy of a dictionary or a stream, its entries its own. */
export const copyOf = (value: PdfDict): PdfDict =>
  value instanceof PdfStream ? new PdfStream(value, value.data) : value.clone();

const withResources =
  (borrower: PdfDict) =>
  (resources: PdfDict): PdfDict => {
    const copy = copyOf(borrower);
    copy.set('Resources', resources);
    return copy;
  };

/** The names a content stream names anything by. */
export function namesOf(content: Uint8Array): ReadonlySet<string> {
  const names = new Set<string>();
  const scanner = new ContentScanner(content);
  for (let token = scanner.next(); token; token = scanner.next())
    if (token.kind === 'value' && token.value.kind === 'name') names.add(token.value.name);
    else if (token.kind === 'operator' && token.word === 'ID') scanner.inlineData();
  return names;
}

/** The names a stream's content names anything by; none for one no filter reads, which draws nothing. */
function namesIn(stream: PdfStream): ReadonlySet<string> {
  try {
    return namesOf(stream.getDecodedData());
  } catch {
    return new Set();
  }
}

/** Gives what draws from the resources of a file's pages resources of its own, each copy made once. */
export class ResourceLender {
  readonly #pdf: PDF;
  readonly #copies = new Map<string, PdfRef>();
  readonly #names = new Map<PdfStream, ReadonlySet<string>>();
  readonly #direct = new Map<PdfObject, number>();

  constructor(pdf: PDF) {
    this.#pdf = pdf;
  }

  /** `resources` with each borrower in them in its copy's place; the same resources where nothing borrows. */
  lent(resources: PdfDict): PdfDict {
    let lent: PdfDict | null = null;
    for (const [category, held] of resources) {
      const entries = resolved(this.#pdf, held);
      if (!(entries instanceof PdfDict)) continue;
      let changed: PdfDict | null = null;
      for (const [name, value] of entries) {
        const copy = this.#copy(category.value, value, resources);
        if (copy) (changed ??= entries.clone()).set(name, copy);
      }
      if (changed) (lent ??= resources.clone()).set(category, changed);
    }
    return lent ?? resources;
  }

  /** The copy of a borrower, one for every page that lends it the same; null where the entry borrows nothing. */
  #copy(category: string, value: PdfObject, resources: PdfDict): PdfRef | null {
    const borrower = this.#borrower(category, value);
    const lent = borrower && this.#lentTo(borrower, resources);
    if (!lent || lent.length === 0) return null;
    const key = [value, ...lent.map((each) => each.value)]
      .map((each, at) => {
        const named = at === 0 ? '' : `${lent[at - 1]!.category}/${lent[at - 1]!.name}=`;
        return `${named}${this.#identity(each)}`;
      })
      .join(' ');
    const made = this.#copies.get(key);
    if (made) return made;
    const own = new PdfDict();
    for (const { category: kind, name, value: entry } of lent) {
      const entries = own.get(kind);
      if (entries instanceof PdfDict) entries.set(name, entry);
      else own.set(kind, PdfDict.of({ [name]: entry }));
    }
    const copy = this.#pdf.register(borrower.given(own));
    this.#copies.set(key, copy);
    return copy;
  }

  /** What a borrower draws with of the resources, and what that draws with in turn, in the order found. */
  #lentTo(borrower: Borrower, resources: PdfDict): Lent[] {
    const found = new Map<string, Lent>();
    const waiting = [borrower];
    for (const each of waiting) {
      const names = new Set<string>(DEFAULT_SPACES);
      for (const stream of each.contents) for (const name of this.#namesOf(stream)) names.add(name);
      for (const [category, held] of resources) {
        const entries = resolved(this.#pdf, held);
        if (!(entries instanceof PdfDict)) continue;
        for (const name of names) {
          const value = entries.get(name);
          const key = `${category.value}/${name}`;
          if (value === undefined || found.has(key)) continue;
          found.set(key, { category: category.value, name, value });
          const inner = this.#borrower(category.value, value);
          if (inner) waiting.push(inner);
        }
      }
    }
    return [...found.values()];
  }

  #namesOf(stream: PdfStream): ReadonlySet<string> {
    const known = this.#names.get(stream) ?? namesIn(stream);
    this.#names.set(stream, known);
    return known;
  }

  /** A value by its reference, or, written in place, by which one it is. */
  #identity(value: PdfObject): string {
    if (value instanceof PdfRef) return `${value.objectNumber}:${value.generation}`;
    const known = this.#direct.get(value) ?? this.#direct.size;
    this.#direct.set(value, known);
    return `direct:${known}`;
  }

  /** The entry as something that draws without resources of its own; null where it draws nothing, or has them. */
  #borrower(category: string, value: PdfObject): Borrower | null {
    const read = resolved(this.#pdf, value);
    if (!(read instanceof PdfDict)) return null;
    if (category === 'ExtGState') {
      const mask = resolved(this.#pdf, read.get('SMask'));
      const group = mask instanceof PdfDict ? resolved(this.#pdf, mask.get('G')) : undefined;
      if (!(mask instanceof PdfDict) || !(group instanceof PdfStream) || group.has('Resources'))
        return null;
      return {
        contents: [group],
        given: (resources) => {
          const seen = copyOf(mask);
          seen.set('G', this.#pdf.register(withResources(group)(resources)));
          const state = copyOf(read);
          state.set('SMask', seen);
          return state;
        },
      };
    }
    if (read.has('Resources')) return null;
    if (category === 'Font') {
      if (read.getName('Subtype')?.value !== 'Type3') return null;
      const glyphs = resolved(this.#pdf, read.get('CharProcs'));
      const contents = glyphs instanceof PdfDict ? [...glyphs] : [];
      return {
        contents: contents.flatMap(([, glyph]) => {
          const drawn = resolved(this.#pdf, glyph);
          return drawn instanceof PdfStream ? [drawn] : [];
        }),
        given: withResources(read),
      };
    }
    const draws =
      read instanceof PdfStream &&
      ((category === 'XObject' && read.getName('Subtype')?.value === 'Form') ||
        category === 'Pattern');
    return draws ? { contents: [read], given: withResources(read) } : null;
  }
}
