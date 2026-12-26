// What a content stream draws under redactions, whatever draws it (docs/specs/035-pdf-documents/
// redaction-and-protection.md "What applying does to the content", "The test of a redaction"): a page's content read
// operator by operator, and every form, tiling pattern, soft mask and Type 3 glyph it draws with, each where it lies on
// the page. One reading, used twice. Applying cuts by it: a shape and a clip are written again outside the boxes, a
// pattern, a mask and a form are given a copy of what is left, once for each place drawn, and what cannot be cut goes
// whole. The check that follows reads the written file by it and asks that nothing is found. What the reader itself
// removes, text and the pixels of pictures, is laid on a page of its own where it stands in anything but the page
// (redaction-asides.ts).
import { PdfDict, PdfNumber, PdfRef, PdfStream, type PDF, type PdfObject } from '@libpdf/core';
import type { PageMatrix } from '../engine-contract';
import { PDF_MAX_TREE_DEPTH, PDF_REDACTION_DRAWINGS_MAX, PDF_REDACTION_TILES_MAX } from '../limits';
import type { Box } from '../mark';
import { PageView } from '../page-view';
import { around, boundsUnder, EVERYWHERE, meets } from '../redaction-boxes';
import { PatternTiles, type PatternCell } from '../redaction-tiles';
import { copyOf } from './borrowed-resources';
import { stringWritten } from './content-operands';
import { written } from './content-operations';
import { ContentState } from './content-state';
import {
  isTiling,
  tagsOf,
  TooMuchUnder,
  type Aside,
  type PictureBlank,
  type Read,
  type Region,
  type UnderKind,
  type Within,
} from './drawn-under';
import { IDENTITY } from './object-matrix';
import { resolved } from './page-content';
import { numbersOf } from './scale-annotations';
import { pictureBox } from './shading-reach';
import { StreamReading } from './stream-reading';
import { StreamResources } from './stream-resources';
import type { Pen } from './text-reach';
import { readFont, type FontRead } from './type3-glyphs';

/** A space's code, which the space between words widens. */
const SPACE = 0x20;

/** What is asked of a file: to cut it, to be read alone, or only the bounds of what a stream draws. */
type Work =
  | { readonly kind: 'cut' }
  | { readonly kind: 'check'; readonly blank: PictureBlank }
  | { readonly kind: 'ink'; readonly drawn: Box[] };

/** What a form, a pattern or a picture holds of its own making, which nothing draws. */
const UNDRAWN_ENTRIES = [
  'Metadata',
  'PieceInfo',
  'LastModified',
  'Alternates',
  'OPI',
  'Measure',
  'PtData',
] as const;

const latin = (text: string): Uint8Array => Uint8Array.from(text, (char) => char.charCodeAt(0));

/** Reads what a file's streams draw under boxes. One for each apply or check, over one writer. */
export class UnderRedactions {
  readonly pdf: PDF;
  #work: Work;
  /** Streams a copy stands for now, by their bytes: gone from the file where nothing else draws them. */
  readonly replaced = new Set<Uint8Array>();
  /** The Type 3 fonts whose glyphs were read. */
  readonly type3 = new Set<PdfDict>();
  readonly asides: Aside[] = [];
  readonly found = new Map<UnderKind, number>();
  /** Marked content part of which lay under a box: what the structure tree says of it is to go too. */
  readonly tagged = new Map<number, Set<number>>();
  /** Whether more was taken than lay under the boxes, since last asked. */
  #widened = false;
  #drawings = 0;
  readonly #fonts = new Map<PdfDict, FontRead>();
  readonly #inks = new Map<PdfStream, Box | null>();
  readonly #patterns = new Map<string, PdfObject>();
  readonly #ids = new Map<PdfObject, number>();
  /** Patterns made here, cut already. */
  readonly #cutPatterns = new Set<PdfObject>();

  constructor(pdf: PDF, blank?: PictureBlank) {
    this.pdf = pdf;
    this.#work = blank ? { kind: 'check', blank } : { kind: 'cut' };
  }

  get cuts(): boolean {
    return this.#work.kind === 'cut';
  }

  widened(): boolean {
    const was = this.#widened;
    this.#widened = false;
    return was;
  }

  /** A page's content under its boxes. */
  page(
    content: Uint8Array,
    resources: PdfDict,
    boxes: readonly Box[],
    { tags = null, shown = EVERYWHERE }: { tags?: number | null; shown?: Box } = {},
  ): Read {
    return this.read(content, resources, ContentState.first(), {
      boxes,
      lent: resources,
      streams: new Set(),
      tags,
      page: shown,
      unseen: false,
    });
  }

  /** Whether only the bounds of what is drawn are asked. */
  get isMeasuring(): boolean {
    return this.#work.kind === 'ink';
  }

  /** Whether a written file is looked through for what is left. */
  get isChecking(): boolean {
    return this.#work.kind === 'check';
  }

  /** Notes that more is taken than lies under the boxes. */
  widen(): void {
    this.#widened = true;
  }

  /** Whether a picture may still show something under the boxes, in a file that is only read. */
  shows(picture: PdfStream | null, matrix: PageMatrix, boxes: readonly Box[]): boolean {
    return this.#work.kind === 'check' && !(picture && this.#work.blank(picture, matrix, boxes));
  }

  /** One stream's content read, and cut where it is to be. */
  read(content: Uint8Array, own: PdfDict, start: ContentState, within: Within): Read {
    this.#drawings += 1;
    if (this.#drawings > PDF_REDACTION_DRAWINGS_MAX || within.streams.size > PDF_MAX_TREE_DEPTH)
      throw new TooMuchUnder();
    return new StreamReading(this, content, own, start, within).read();
  }

  note(kind: UnderKind): void {
    this.found.set(kind, (this.found.get(kind) ?? 0) + 1);
  }

  ink(box: Box | null): void {
    if (box && this.#work.kind === 'ink') this.#work.drawn.push(box);
  }

  #id(value: PdfObject): string {
    if (value instanceof PdfRef) return `${value.objectNumber}`;
    const known = this.#ids.get(value) ?? this.#ids.size;
    this.#ids.set(value, known);
    return `direct:${known}`;
  }

  decoded(stream: PdfStream): Uint8Array | null {
    try {
      return stream.getDecodedData();
    } catch {
      return null;
    }
  }

  /** The matrix of a form or a pattern; one a reader does not read is none. */
  matrixOf(dict: PdfDict): PageMatrix {
    const own = numbersOf(this.pdf, dict.get('Matrix'));
    return own?.length === 6 ? (own as unknown as PageMatrix) : IDENTITY;
  }

  boxOf(dict: PdfDict): Box | null {
    const box = numbersOf(this.pdf, dict.get('BBox'));
    if (box?.length !== 4) return null;
    const [x1, y1, x2, y2] = box as [number, number, number, number];
    return [Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)];
  }

  resourcesOf(dict: PdfDict): PdfDict | null {
    const own = resolved(this.pdf, dict.get('Resources'));
    return own instanceof PdfDict ? own : null;
  }

  /** `stream` with other entries and content, as an object of its own. */
  #copy(stream: PdfStream, content: Uint8Array, resources: PdfDict): PdfStream {
    const copy = new PdfStream(stream, stream.data);
    for (const key of UNDRAWN_ENTRIES) copy.delete(key);
    copy.setData(content);
    copy.set('Resources', resources);
    this.replaced.add(stream.data);
    return copy;
  }

  /** What stands in a stream's place: its content cut, or, where the reader has work in it, laid aside for it. */
  standIn(stream: PdfStream, read: Read, state: ContentState, boxes: readonly Box[]): PdfRef {
    const copy = this.#copy(stream, read.content, read.resources);
    if (read.forReader)
      this.#layAside(copy, read, state, boxes, stream.has('Group'), tagsOf(stream));
    return this.pdf.register(copy);
  }

  /** Content laid aside for the reader, with what it would have been drawn with said before it. */
  #layAside(
    stream: PdfStream | null,
    read: Pick<Read, 'content' | 'resources'>,
    state: ContentState,
    boxes: readonly Box[],
    group = false,
    tags: number | null = null,
  ): void {
    const resources = new StreamResources(this.pdf, read.resources);
    const before = latin(`${ContentState.saidAgain(state, group, resources)}\n`);
    const content = new Uint8Array(before.length + read.content.length);
    content.set(before);
    content.set(read.content, before.length);
    const { matrix } = state;
    this.asides.push({
      stream,
      content,
      resources: resources.drawnBy(content),
      matrix,
      boxes,
      tags,
    });
  }

  /** Whether a colour paints a shading that may be a picture, over the boxes. */
  shadesUnder({ pattern }: ContentState['fill'], under: readonly Box[], base: PageMatrix): boolean {
    if (!pattern || isTiling(pattern.dict)) return false;
    const shading = resolved(this.pdf, pattern.dict.get('Shading'));
    const reach = shading instanceof PdfDict ? pictureBox(this.pdf, shading) : EVERYWHERE;
    if (!reach) return false;
    const paints = boundsUnder(reach, PageView.compose(this.matrixOf(pattern.dict), base));
    return under.some((box) => meets(box, paints));
  }

  /** A picture drawn under a box, an object of its own, so only this drawing of it loses what lies there. */
  pictureCopy(picture: PdfStream): PdfRef {
    const copy = new PdfStream(picture, picture.data);
    for (const key of UNDRAWN_ENTRIES) copy.delete(key);
    this.replaced.add(picture.data);
    for (const key of ['SMask', 'Mask']) {
      const mask = resolved(this.pdf, picture.get(key));
      if (!(mask instanceof PdfStream)) continue;
      this.replaced.add(mask.data);
      const own = new PdfStream(mask, mask.data);
      for (const entry of UNDRAWN_ENTRIES) own.delete(entry);
      copy.set(key, this.pdf.register(own));
    }
    return this.pdf.register(copy);
  }

  /** A graphics state whose soft mask is cut under the boxes; null where nothing of it lies there. */
  maskUnder(
    set: PdfDict,
    state: ContentState,
    within: Within,
  ): { readonly state: PdfRef; readonly isCut: boolean } | null {
    const mask = resolved(this.pdf, set.get('SMask'));
    const group = mask instanceof PdfDict ? resolved(this.pdf, mask.get('G')) : undefined;
    if (!(mask instanceof PdfDict) || !(group instanceof PdfStream)) return null;
    if (within.streams.has(group)) return null;
    const matrix = PageView.compose(this.matrixOf(group), state.matrix);
    const box = this.boxOf(group);
    const reach = box ? boundsUnder(box, matrix) : EVERYWHERE;
    if (!within.boxes.some((each) => meets(each, reach))) return null;
    const drawn = this.decoded(group);
    if (!drawn) {
      this.note('unread');
      return null;
    }
    const first = ContentState.first(matrix);
    const read = this.read(drawn, this.resourcesOf(group) ?? within.lent, first, {
      ...within,
      streams: new Set([...within.streams, group]),
      tags: null,
      unseen: true,
    });
    if (!this.cuts) {
      if (read.forReader && !within.unseen) this.#layAside(null, read, first, within.boxes);
      return null;
    }
    if (!read.changed && !read.forReader) return null;
    const seen = copyOf(mask);
    seen.set('G', this.standIn(group, read, first, within.boxes));
    const whole = copyOf(set);
    whole.set('SMask', seen);
    return { state: this.pdf.register(whole), isCut: read.changed };
  }

  /**
   * A tiling pattern whose cell is cut where any of its repeats lies under the boxes; null where nothing of it does,
   * or where one of its repeats is seen whole beside them, so it holds nothing they hide.
   */
  patternUnder(
    pattern: PdfDict,
    value: PdfObject,
    boxes: readonly Box[],
    region: Region,
    base: PageMatrix,
    within: Within,
  ): PdfObject | null {
    if (this.#cutPatterns.has(value) || !(pattern instanceof PdfStream)) return null;
    if (within.streams.has(pattern)) return null;
    const matrix = PageView.compose(this.matrixOf(pattern), base);
    const step = (key: string): number => {
      const read = resolved(this.pdf, pattern.get(key));
      return read instanceof PdfNumber ? read.value : 0;
    };
    const box = this.boxOf(pattern);
    const cell: PatternCell | null = box && {
      box,
      xStep: step('XStep'),
      yStep: step('YStep'),
      matrix,
    };
    const key = [this.#id(value), ...matrix, ...boxes.flat()].join(' ');
    const known = this.#patterns.get(key);
    if (known) return known;
    const folded =
      cell &&
      PatternTiles.hidden(
        cell,
        boxes,
        { seen: region.whole, all: within.boxes },
        PDF_REDACTION_TILES_MAX,
      );
    const drawn = this.decoded(pattern);
    const made = (ref: PdfRef): PdfRef => {
      this.#patterns.set(key, ref);
      this.#cutPatterns.add(ref);
      if (!cell || !region.box || PatternTiles.repeats(cell, region.box)) this.#widened = true;
      return ref;
    };
    if (!folded || !drawn) {
      if (drawn && drawn.length === 0) return null;
      if (!this.cuts) {
        if (drawn && !this.#draws(drawn, pattern, within)) return null;
        this.note(drawn ? 'pattern' : 'unread');
        return null;
      }
      return made(this.pdf.register(this.#copy(pattern, new Uint8Array(0), new PdfDict())));
    }
    if (folded.length === 0) return null;
    const first = ContentState.first(matrix);
    const read = this.read(drawn, this.resourcesOf(pattern) ?? within.lent, first, {
      ...within,
      boxes: folded,
      streams: new Set([...within.streams, pattern]),
      tags: null,
      unseen: true,
    });
    if (!this.cuts) {
      if (read.forReader && !within.unseen) this.#layAside(null, read, first, folded);
      return null;
    }
    if (!read.changed && !read.forReader) return null;
    return made(this.standIn(pattern, read, first, folded));
  }

  /** Whether a stream draws anything at all. */
  #draws(content: Uint8Array, stream: PdfStream, within: Within): boolean {
    return this.#inkOf(stream, content, within) !== null;
  }

  /** The bounds of all a stream draws, in its own space; null where it draws nothing. */
  #inkOf(stream: PdfStream, content: Uint8Array, within: Within): Box | null {
    const known = this.#inks.get(stream);
    if (known !== undefined) return known;
    const work = this.#work;
    const drawn: Box[] = [];
    this.#work = { kind: 'ink', drawn };
    try {
      this.read(content, this.resourcesOf(stream) ?? within.lent, ContentState.first(), {
        ...within,
        boxes: [],
        streams: new Set([...within.streams, stream]),
        tags: null,
      });
    } finally {
      this.#work = work;
    }
    const ink = drawn.length === 0 ? null : drawn.reduce(around);
    this.#inks.set(stream, ink);
    return ink;
  }

  /**
   * Text's glyphs passed over, the pen moved on. A Type 3 glyph whose own drawing reaches under a box is taken out: then
   * the operands of what is left, each glyph gone a move as wide; null where none is.
   */
  glyphs(
    font: PdfDict,
    shown: readonly (readonly number[] | number)[],
    state: ContentState,
    pen: Pen,
    boxes: readonly Box[],
    within: Within,
  ): string | null {
    const { size, charSpace, wordSpace, scale, rise } = state.text;
    const read = this.#fonts.get(font) ?? readFont(this.pdf, font);
    this.#fonts.set(font, read);
    if (this.#work.kind === 'ink') this.#work.drawn.push(EVERYWHERE);
    // Where nothing is asked of a glyph, only how far the pen went is.
    if (read.glyph) this.type3.add(font);
    if (boxes.length === 0) return null;
    const lent = this.resourcesOf(font) ?? within.lent;
    const parts: string[] = [];
    let run: number[] = [];
    let isCut = false;
    const flush = () => {
      if (run.length > 0) parts.push(stringWritten(run));
      run = [];
    };
    const move = (by: number) => {
      pen.at = PageView.compose([1, 0, 0, 1, by * scale, 0], pen.at);
    };
    for (const each of shown) {
      if (typeof each === 'number') {
        flush();
        parts.push(String(each));
        move((-each / 1000) * size);
        continue;
      }
      if (!read.glyph && !pen.known) continue;
      for (const code of each) {
        const glyph = read.glyph?.(code) ?? null;
        const ink = glyph && this.#glyphInk(read, glyph, { ...within, lent });
        const set: PageMatrix = [size * scale, 0, 0, size, 0, rise];
        const placed = PageView.compose(
          read.matrix,
          PageView.compose(set, PageView.compose(pen.at, state.matrix)),
        );
        const isUnder =
          ink !== null &&
          (pen.known
            ? boxes.some((box) => meets(box, boundsUnder(ink, placed)))
            : this.#work.kind === 'check');
        const advance = read.advance(code);
        const by = (advance ?? 0) * size + charSpace + (code === SPACE ? wordSpace : 0);
        if (isUnder) {
          flush();
          isCut = true;
          if (size !== 0) parts.push(written((-by / size) * 1000));
        } else run.push(code);
        // A Type 3 code its font gives no width moves the pen by none.
        if (advance === null && !read.glyph) pen.known = false;
        move(by);
      }
    }
    flush();
    return isCut ? parts.join(' ') : null;
  }

  /** The bounds of a glyph's drawing; its font's box where text within it hides how far it reaches. */
  #glyphInk(font: FontRead, glyph: PdfStream, within: Within): Box | null {
    const content = this.decoded(glyph);
    const ink = content && this.#inkOf(glyph, content, within);
    return ink && !ink.every(Number.isFinite) ? (font.box ?? ink) : ink;
  }
}
