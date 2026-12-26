// What a file still draws, once part of it is drawn by copies (docs/specs/035-pdf-documents/redaction-and-protection.md
// "What applying does to the content"). A list of resources may be shared by pages that draw nothing of it, and a
// structure tree may name a form no page draws: what a copy stands for is emptied where nothing draws it any more, and
// a Type 3 font keeps only the glyphs some text shows.
import { PdfDict, PdfStream, type PDF, type PdfObject } from '@libpdf/core';
import { shownIn } from './content-operands';
import { operationsOf } from './content-operations';
import { inherited } from './inherited';
import { entriesOf } from './kept-resources';
import { contentStreamsOf, joinedContent, resolved } from './page-content';
import { reachedFrom } from './reached-objects';
import { glyphNames, glyphsOf, isType3 } from './type3-glyphs';

const WORDS: ReadonlySet<string> = new Set([
  ...['q', 'Q', 'Do', 'gs', 'sc', 'scn', 'SC', 'SCN', 'Tf', 'Tj', 'TJ', "'", '"'],
]);
/** Entries that lead out of what a page draws, back to the page or to the file. */
const OUTWARDS: ReadonlySet<string> = new Set([
  'Parent',
  'P',
  'Popup',
  'IRT',
  'Dest',
  'A',
  'AA',
  'StructParent',
]);

/** What a file's pages and annotations draw, of the streams and the fonts asked after. */
class Drawn {
  readonly streams = new Set<PdfStream>();
  readonly codes = new Map<PdfDict, Set<number>>();
  readonly #pdf: PDF;
  readonly #read = new Set<string>();
  readonly #ids = new Map<object, number>();

  constructor(pdf: PDF) {
    this.#pdf = pdf;
  }

  #id(value: object | null): number {
    if (!value) return -1;
    const id = this.#ids.get(value) ?? this.#ids.size;
    this.#ids.set(value, id);
    return id;
  }

  /** A stream that draws, with the resources it takes where it has none and the font it starts in. */
  stream(stream: PdfStream, lent: PdfDict, font: PdfDict | null): void {
    this.streams.add(stream);
    const own = resolved(this.#pdf, stream.get('Resources'));
    const resources = own instanceof PdfDict ? own : lent;
    const key = `${this.#id(stream)} ${this.#id(resources)} ${this.#id(font)}`;
    if (this.#read.has(key)) return;
    this.#read.add(key);
    let content: Uint8Array;
    try {
      content = stream.getDecodedData();
    } catch {
      return;
    }
    this.content(content, resources, font);
  }

  content(content: Uint8Array, resources: PdfDict, start: PdfDict | null): void {
    let font = start;
    const saved: (PdfDict | null)[] = [];
    const named = (category: string, name: string | undefined): PdfObject | undefined =>
      name === undefined
        ? undefined
        : resolved(this.#pdf, entriesOf(this.#pdf, resources, category)?.get(name));
    for (const { word, operands, names } of operationsOf(content, WORDS)) {
      if (word === 'q') saved.push(font);
      else if (word === 'Q') font = saved.pop() ?? font;
      else if (word === 'Tf') {
        const read = named('Font', names[0]);
        font = read instanceof PdfDict ? read : null;
      } else if (word === 'Do') {
        const drawn = named('XObject', names[0]);
        if (!(drawn instanceof PdfStream)) continue;
        if (drawn.getName('Subtype')?.value === 'Image') this.#picture(drawn);
        else this.stream(drawn, resources, font);
      } else if (word === 'gs') {
        const state = named('ExtGState', names[0]);
        const mask = state instanceof PdfDict ? resolved(this.#pdf, state.get('SMask')) : undefined;
        const group = mask instanceof PdfDict ? resolved(this.#pdf, mask.get('G')) : undefined;
        if (group instanceof PdfStream) this.stream(group, resources, null);
      } else if (word.toLowerCase().startsWith('sc')) {
        const pattern = named('Pattern', names.at(-1));
        if (pattern instanceof PdfStream) this.stream(pattern, resources, null);
      } else if (font && isType3(font)) this.#show(font, operands, resources);
    }
  }

  #picture(picture: PdfStream): void {
    this.streams.add(picture);
    for (const key of ['SMask', 'Mask']) {
      const mask = resolved(this.#pdf, picture.get(key));
      if (mask instanceof PdfStream) this.streams.add(mask);
    }
  }

  #show(font: PdfDict, operands: string, lent: PdfDict): void {
    const codes = this.codes.get(font) ?? new Set<number>();
    this.codes.set(font, codes);
    const own = resolved(this.#pdf, font.get('Resources'));
    const glyphs = glyphsOf(this.#pdf, font);
    const names = glyphNames(this.#pdf, font);
    for (const shown of shownIn(operands)) {
      if (typeof shown === 'number') continue;
      for (const code of shown) {
        if (codes.has(code)) continue;
        codes.add(code);
        const name = names.get(code);
        const glyph = name === undefined ? undefined : resolved(this.#pdf, glyphs?.get(name));
        if (glyph instanceof PdfStream)
          this.stream(glyph, own instanceof PdfDict ? own : lent, null);
      }
    }
  }
}

/** The content each page draws, its own and its annotations', where what it draws with leads to a value sought. */
function drawnWhere(pdf: PDF, sought: (value: PdfObject) => boolean): Drawn {
  const drawn = new Drawn(pdf);
  const clear = new Set<PdfObject>();
  const leadsThere = (root: PdfObject | undefined): boolean => {
    const passed: PdfObject[] = [];
    for (const value of reachedFrom(
      pdf,
      root,
      (each, key) =>
        !(key !== null && OUTWARDS.has(key)) && !clear.has(resolved(pdf, each) ?? each),
    )) {
      if (sought(value)) return true;
      passed.push(value);
    }
    for (const value of passed) clear.add(value);
    return false;
  };
  for (const { dict: page } of pdf.getPages()) {
    const named = inherited(pdf, page, 'Resources');
    const resources = resolved(pdf, named);
    if (resources instanceof PdfDict && leadsThere(named)) {
      const content = joinedContent(contentStreamsOf(pdf, page));
      if (content) drawn.content(content, resources, null);
    }
    const annotations = resolved(pdf, page.get('Annots'));
    if (!annotations) continue;
    for (const value of reachedFrom(
      pdf,
      annotations,
      (_, key) => key === null || !OUTWARDS.has(key),
    )) {
      if (!(value instanceof PdfDict) || !value.has('AP')) continue;
      const looks = resolved(pdf, value.get('AP'));
      if (!(looks instanceof PdfDict) || !leadsThere(looks)) continue;
      for (const [, look] of looks) {
        const read = resolved(pdf, look);
        const each =
          read instanceof PdfStream
            ? [read]
            : read instanceof PdfDict
              ? [...read].map(([, one]) => resolved(pdf, one))
              : [];
        for (const stream of each)
          if (stream instanceof PdfStream) drawn.stream(stream, new PdfDict(), null);
      }
    }
  }
  return drawn;
}

/**
 * Empties every stream holding the bytes of one that copies stand for, where nothing draws it any more; and takes from
 * `fonts` the glyphs no text shows.
 */
export function emptyUndrawn(
  pdf: PDF,
  replaced: ReadonlySet<Uint8Array>,
  fonts: ReadonlySet<PdfDict>,
): void {
  if (replaced.size === 0 && fonts.size === 0) return;
  const drawn = drawnWhere(
    pdf,
    (value) =>
      (value instanceof PdfStream && replaced.has(value.data)) ||
      (value instanceof PdfDict && fonts.has(value)),
  );
  for (const font of fonts) {
    const glyphs = glyphsOf(pdf, font);
    if (!glyphs) continue;
    const names = glyphNames(pdf, font);
    const shown = new Set([...(drawn.codes.get(font) ?? [])].map((code) => names.get(code)));
    const kept = glyphs.clone();
    for (const name of glyphs.keys()) if (!shown.has(name.value)) kept.delete(name);
    font.set('CharProcs', kept);
  }
  if (replaced.size === 0) return;
  for (const value of reachedFrom(pdf, pdf.getCatalog())) {
    if (!(value instanceof PdfStream) || !replaced.has(value.data) || drawn.streams.has(value))
      continue;
    for (const key of [...value.keys()]) if (!KEPT_OF_EMPTIED.has(key.value)) value.delete(key);
    value.setData(new Uint8Array(0));
  }
}

/** What an emptied stream still says of itself: enough to be read as what it was. */
const KEPT_OF_EMPTIED: ReadonlySet<string> = new Set([
  'Type',
  'Subtype',
  'BBox',
  'Width',
  'Height',
]);
