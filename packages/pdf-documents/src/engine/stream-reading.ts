// One content stream read operator by operator for what it draws under redactions, and written again without it
// (docs/specs/035-pdf-documents/redaction-and-protection.md "What applying does to the content"): the page's own, or
// that of a form, a tiling pattern, a soft mask or a glyph, each at the place it is drawn (under-redactions.ts reads
// the ones it draws with). Shapes and clips are cut here; everything else is given a copy of what is left of it.
import { PdfArray, PdfDict, PdfNumber, PdfRef, PdfStream, type PdfObject } from '@libpdf/core';
import type { PageMatrix } from '../engine-contract';
import { PDF_REDACTION_STROKE_SLACK_PT } from '../limits';
import type { Box } from '../mark';
import {
  boundsOf,
  boundsUnder,
  corners,
  EVERYWHERE,
  holds,
  boxesApart,
  meets,
  shared,
  sharedWith,
  wider,
} from '../redaction-boxes';
import { PageView } from '../page-view';
import { RedactionCut, type CutOutline } from '../redaction-cut';
import { nameWritten, operandsOf, shownIn, withoutEntries } from './content-operands';
import {
  numbersIn,
  operationsOf,
  ReplacedContent,
  type ContentOperation,
} from './content-operations';
import {
  outlineOf,
  PATH_OPERANDS,
  PATH_WORDS,
  PathBuilder,
  cutPath,
  type BuiltPath,
  type CutPath,
} from './content-path';
import { ContentState, PLAIN, plainlySet, type Said, type SaidKey } from './content-state';
import { IDENTITY } from './object-matrix';
import { resolved } from './page-content';
import { pictureBox } from './shading-reach';
import { APPLIED_REDACTION_KEY } from './redaction-applied';
import { StreamResources } from './stream-resources';
import { CONTENT_WORDS } from './tagged-words';
import { PEN, reachOfText, type Pen } from './text-reach';
import {
  isTiling,
  tagsOf,
  type Read,
  type Region,
  type UnderKind,
  type Within,
} from './drawn-under';
import { drawsOwnGlyphs } from './type3-glyphs';
import type { UnderRedactions } from './under-redactions';

type Edit = { readonly from: number; readonly to: number; readonly text: string };

/** Marked content still open: whether a redaction drew it, and whether what lay in it is gone from under a box. */
type OpenMark = {
  readonly operation: ContentOperation;
  readonly applied: boolean;
  wordless: boolean;
};

/** What a colour is for. */
type Paint = 'fill' | 'stroke';

const PAINTS: Readonly<Record<string, { fill?: string; stroke?: boolean; close?: boolean }>> = {
  f: { fill: 'f' },
  F: { fill: 'f' },
  'f*': { fill: 'f*' },
  S: { stroke: true },
  s: { stroke: true, close: true },
  B: { fill: 'f', stroke: true },
  'B*': { fill: 'f*', stroke: true },
  b: { fill: 'f', stroke: true, close: true },
  'b*': { fill: 'f*', stroke: true, close: true },
  n: {},
};
/** Operators that say one thing of the state, said again as they stand. */
const PLAINLY_SAID: ReadonlySet<string> = new Set([
  'w',
  'J',
  'j',
  'd',
  'M',
  'ri',
  'i',
  'Tc',
  'Tw',
  'Tz',
  'TL',
  'Ts',
  'Tr',
]);

/** How a redaction's own drawing is marked (redaction-applied.ts), as it is written. */
const APPLIED_MARK = new RegExp(`^/Artifact\\s*<<\\s*/${APPLIED_REDACTION_KEY}\\s+true\\s*>>$`);
const APPLIED: ReadonlySet<string> = new Set([APPLIED_REDACTION_KEY]);

/** Operators that draw nothing and say nothing: how a glyph is measured, and what a newer reader alone may know. */
const DRAWS_NOTHING: ReadonlySet<string> = new Set(['d0', 'd1', 'BX', 'EX', 'EI', 'ET']);
const NO_PATH = '0 0 0 0 re';
const UNIT: Box = [0, 0, 1, 1];
const ALL = { has: () => true } as unknown as ReadonlySet<string>;

const same = (a: PdfObject, b: PdfObject): boolean =>
  a === b || (a instanceof PdfRef && b instanceof PdfRef && a.objectNumber === b.objectNumber);

/** The least opacity at which what is painted is taken to be seen. */
const OPACITY_SEEN = 0.1;
/** The text rendering modes from this one on clip what follows by the text's own shapes. */
const CLIPPING_MODE = 4;
/** Painted somewhere: over which part of the boxes is not known. */
const UNKNOWN_REGION: Region = { box: null, whole: [] };
const NOWHERE: Box = [0, 0, 0, 0];
/** What is written of a path for one way it is painted, and whether that is anything but what was there. */
type Written = { readonly text: string; readonly isNew: boolean };
const NOTHING_LEFT: Written = { text: '', isNew: true };

/** Reads one content stream. */
export class StreamReading {
  readonly #file: UnderRedactions;
  readonly #content: Uint8Array;
  readonly #own: PdfDict;
  readonly #resources: StreamResources;
  readonly #start: ContentState;
  readonly #within: Within;
  readonly #boxes: readonly Box[];
  readonly #edits: Edit[] = [];
  /** Marked content open where the reading is, and all there was. */
  readonly #marks: OpenMark[] = [];
  readonly #marked: OpenMark[] = [];
  readonly #saved: ContentState[] = [];
  #state: ContentState;
  /** The path being built, by which operators, and what it clips by once it is painted. */
  #path = new PathBuilder();
  #built: ContentOperation[] = [];
  #clip: string | null = null;
  #pen: Pen = { ...PEN };
  /** Where the inline picture being read starts. */
  #inline: ContentOperation | null = null;
  #changed = false;
  #forReader = false;
  #textUnder = false;

  /** `own`: the resources the content names; `start`: the state it is drawn in. */
  constructor(
    file: UnderRedactions,
    content: Uint8Array,
    own: PdfDict,
    start: ContentState,
    within: Within,
  ) {
    this.#file = file;
    this.#content = content;
    this.#own = own;
    this.#resources = new StreamResources(file.pdf, own);
    this.#start = start;
    this.#state = start;
    this.#within = within;
    this.#boxes = within.boxes;
  }

  /** Reads the content through; what is left of it, and what was found. */
  read(): Read {
    for (const operation of operationsOf(this.#content, ALL)) this.#take(operation);
    return this.#written();
  }

  #put({ from, to }: ContentOperation, text: string): void {
    this.#edits.push({ from, to, text });
  }

  /** Says `text` before an operator that stays. */
  #before({ from }: ContentOperation, text: string): void {
    if (text !== '') this.#edits.push({ from, to: from, text });
  }

  /** What is said in the place of the content marked here goes: part of it lay under a box. */
  #speechless(): void {
    if (this.#marks.length === 0) return;
    this.#changed = true;
    for (const mark of this.#marks) mark.wordless = true;
  }

  #cut(kind: UnderKind): void {
    this.#changed = true;
    this.#file.note(kind);
    this.#speechless();
  }

  /** What no reading is sure of: taken off, or, where the file is only read, found. */
  #unread(operation: ContentOperation): void {
    if (this.#boxes.length === 0 || this.#isApplied()) return;
    this.#cut('unread');
    this.#put(operation, '');
    this.#file.widen();
  }

  /** Whether what is drawn here is a redaction's own drawing, which the check passes over. */
  #isApplied(): boolean {
    return this.#file.isChecking && this.#marks.some((mark) => mark.applied);
  }

  /** The operator that says the pattern of a colour as it paints under `under`; nothing where it is said already. */
  #pattern(which: Paint, under: readonly Box[], region: Region): string {
    const { pattern: held, said } = this.#state[which];
    if (!held) return '';
    if (this.#isPictured(which, under)) {
      this.#state = { ...this.#state, [which]: PLAIN };
      return which === 'fill' ? '0 g\n' : '0 G\n';
    }
    let value = held.value;
    if (under.length > 0 && isTiling(held.dict)) {
      const cell = this.#file.patternUnder(
        held.dict,
        held.value,
        under,
        region,
        this.#start.matrix,
        this.#within,
      );
      if (cell) {
        value = cell;
        this.#cut('pattern');
      }
    }
    if (!this.#file.cuts || (said && same(said, value))) return '';
    const as = (name: string) => `${held.operands} ${nameWritten(name)} ${held.word}`.trim();
    const names = { category: 'Pattern', value, known: held.name };
    this.#state = ContentState.saying(
      { ...this.#state, [which]: { pattern: held, said: value } },
      which,
      {
        as,
        names,
      },
    );
    return `${as(this.#resources.named(names.category, value, held.name))}\n`;
  }

  /** A path painted, clipped by, or built and left. */
  #paint(operation: ContentOperation): void {
    const { fill, stroke, close } = PAINTS[operation.word]!;
    if (close) this.#path.close();
    const { subpaths } = this.#path;
    const outlines = subpaths.map((sub) => outlineOf(sub, this.#state.matrix));
    const path: BuiltPath = { subpaths, outlines, back: PageView.undone(this.#state.matrix) };
    const operations = [...this.#built, operation];
    const clip = this.#clip;
    this.#path = new PathBuilder();
    this.#built = [];
    this.#clip = null;
    if (outlines.length === 0) return;
    if (!this.#isApplied()) {
      const parts = [
        ...(fill ? [this.#filled(path, fill)] : []),
        ...(stroke ? [this.#stroked(path)] : []),
        ...(clip || !(fill || stroke) ? [this.#unpainted(path, clip)] : []),
      ];
      if (parts.some(({ isNew }) => isNew)) {
        for (const each of operations.slice(0, -1)) this.#put(each, '');
        this.#put(operation, parts.map(({ text }) => text).join('\n'));
      }
    }
    if (clip) this.#clipTo(outlines);
  }

  #clipTo(outlines: readonly CutOutline[]): void {
    this.#state = {
      ...this.#state,
      clip: shared(boundsOf(outlines), this.#clipBounds()) ?? NOWHERE,
      open: boxesApart(outlines, this.#state.open),
    };
  }

  #clipBounds(): Box {
    return this.#state.clip ?? EVERYWHERE;
  }

  /** What a path fills, outside the boxes. */
  #filled(path: BuiltPath, rule: string): Written {
    const { outlines } = path;
    const region = shared(boundsOf(outlines), this.#clipBounds());
    this.#file.ink(region);
    const under = this.#boxes.filter((box) => RedactionCut.fillsUnder(outlines, box));
    const seen = sharedWith(under, region);
    if (this.#isPictured('fill', seen)) return NOTHING_LEFT;
    const said = this.#pattern('fill', seen, { box: region, whole: this.#paintedWhole(outlines) });
    // A plain colour round a box says nothing of what lies there; a pattern is cut out of it.
    const isPatterned = seen.length > 0 && this.#state.fill.pattern !== null;
    return this.#asWritten(this.#areaLeft(path, isPatterned), said, rule);
  }

  /** The upright boxes a fill paints whole and seen on the page; none where that is not plain to see. */
  #paintedWhole(outlines: readonly CutOutline[]): readonly Box[] {
    const { page, unseen } = this.#within;
    const { entries, open } = this.#state;
    const opacity = resolved(this.#file.pdf, entries.get('ca'));
    const isHidden =
      unseen ||
      this.#marks.some(({ operation }) => operation.names[0] === 'OC') ||
      resolved(this.#file.pdf, entries.get('SMask')) instanceof PdfDict ||
      (opacity instanceof PdfNumber && opacity.value < OPACITY_SEEN);
    return isHidden ? [] : sharedWith(boxesApart(outlines, open), page);
  }

  /** What a path strokes, outside the boxes, its width with it. */
  #stroked(path: BuiltPath): Written {
    const { outlines } = path;
    const reach = this.#reachOf(this.#state);
    const region = shared(wider(boundsOf(outlines), reach.whole), this.#clipBounds());
    this.#file.ink(region);
    const wide = this.#boxes.map((box) => wider(box, reach.cut));
    const under = wide.filter((box) => RedactionCut.touches(outlines, [box]));
    const seen = sharedWith(under, region);
    if (this.#isPictured('stroke', seen)) return NOTHING_LEFT;
    const said = this.#pattern('stroke', seen, { box: region, whole: [] });
    const left = cutPath(path, (outline) =>
      RedactionCut.touches([outline], wide) ? RedactionCut.strokes([outline], wide) : null,
    );
    return this.#asWritten(left, said, 'S');
  }

  /** What a path clips by, outside the boxes; one that paints nothing and clips nothing goes where it meets one. */
  #unpainted(path: BuiltPath, clip: string | null): Written {
    const { text, isCut } = this.#areaLeft(path, false);
    if (isCut) this.#cut(clip ? 'clip' : 'shape');
    return { text: clip ? `${text || NO_PATH}\n${clip} n` : '', isNew: isCut };
  }

  #areaLeft(path: BuiltPath, isPatterned: boolean): CutPath {
    return cutPath(path, (outline) => {
      if (!isPatterned && !RedactionCut.edgeUnder(outline, this.#boxes)) return null;
      // Its pieces run on through every other box over it, so each is cut away.
      const over = this.#boxes.filter((box) => RedactionCut.fillsUnder([outline], box));
      return over.length > 0 ? RedactionCut.fills([outline], over) : null;
    });
  }

  #asWritten({ text, isCut }: CutPath, said: string, paint: string): Written {
    if (isCut) this.#cut('shape');
    return {
      text: `${said}${text === '' ? '' : `${text}\n${paint}`}`,
      isNew: isCut || said !== '',
    };
  }

  /** Whether a colour paints what may be a picture over the boxes: it goes whole, since it cannot be cut. */
  #isPictured(which: Paint, under: readonly Box[]): boolean {
    if (!this.#file.shadesUnder(this.#state[which], under, this.#start.matrix)) return false;
    this.#cut('shading');
    this.#file.widen();
    return true;
  }

  #picture(operation: ContentOperation, stream: PdfStream | null) {
    const { matrix } = this.#state;
    const outline = corners(UNIT, matrix);
    const region = shared(boundsOf([outline]), this.#clipBounds());
    this.#file.ink(region);
    const under = this.#boxes.filter((box) => RedactionCut.fillsUnder([outline], box));
    const said = this.#pattern('fill', sharedWith(under, boundsOf([outline])), {
      box: region,
      whole: [],
    });
    let named = operation.operands;
    if (under.length > 0) {
      if (this.#file.cuts) {
        this.#forReader = true;
        if (stream)
          named = nameWritten(this.#resources.named('XObject', this.#file.pictureCopy(stream)));
        this.#cut('picture');
      } else if (this.#file.shows(stream, matrix, under)) this.#cut('picture');
    }
    if (stream && (said !== '' || named !== operation.operands))
      this.#put(operation, `${said}${named} Do`);
    else this.#before(stream ? operation : (this.#inline ?? operation), said);
  }

  #form(operation: ContentOperation, stream: PdfStream) {
    if (this.#within.streams.has(stream)) {
      // A form that draws itself, which no reader draws.
      this.#put(operation, '');
      return;
    }
    const matrix = PageView.compose(this.#file.matrixOf(stream), this.#state.matrix);
    const box = this.#file.boxOf(stream);
    const reach = box ? boundsUnder(box, matrix) : EVERYWHERE;
    if (!this.#file.isMeasuring && !this.#boxes.some((each) => meets(each, reach))) {
      // It may paint with the pattern in force, which is said by now or not at all.
      this.#before(
        operation,
        this.#pattern('fill', [], UNKNOWN_REGION) + this.#pattern('stroke', [], UNKNOWN_REGION),
      );
      return;
    }
    if (this.#file.cuts && this.#boxes.some((each) => holds(each, reach))) {
      this.#put(operation, '');
      this.#cut('shape');
      this.#file.replaced.add(stream.data);
      return;
    }
    const drawn = this.#file.decoded(stream);
    if (!drawn) {
      if (this.#file.isMeasuring) return;
      this.#cut('unread');
      this.#put(operation, '');
      this.#file.widen();
      return;
    }
    const said =
      this.#pattern('fill', this.#boxes, UNKNOWN_REGION) +
      this.#pattern('stroke', this.#boxes, UNKNOWN_REGION);
    const inside: ContentState = {
      ...this.#state,
      matrix,
      clip: shared(reach, this.#clipBounds()) ?? NOWHERE,
      // A layer's form may not show at all.
      open: stream.has('OC')
        ? []
        : box
          ? boxesApart([corners(box, matrix)], this.#state.open)
          : this.#state.open,
    };
    const read = this.#file.read(
      drawn,
      this.#file.resourcesOf(stream) ?? this.#within.lent,
      inside,
      {
        ...this.#within,
        streams: new Set([...this.#within.streams, stream]),
        tags: tagsOf(stream),
      },
    );
    let named = operation.operands;
    if (this.#file.cuts && (read.changed || read.forReader)) {
      const stands = this.#file.standIn(stream, read, inside, this.#boxes);
      named = nameWritten(this.#resources.named('XObject', stands));
      if (read.changed) this.#cut('shape');
      // What of its text lay under a box the reader finds only once it is laid aside.
      if (read.textUnder) this.#speechless();
      this.#textUnder ||= read.textUnder;
      this.#changed = true;
    } else if (!this.#file.cuts && read.forReader) this.#forReader = true;
    if (said !== '' || named !== operation.operands) this.#put(operation, `${said}${named} Do`);
  }

  /** Text shown: the reader's to remove by its glyphs, but for those of a Type 3 font that draw what they like. */
  #text(operation: ContentOperation): void {
    const { word } = operation;
    this.#forReader = true;
    if (word === "'" || word === '"') this.#newLine();
    const shown = shownIn(operation.operands);
    if (word === '"') {
      const [wordSpace, charSpace] = shown.splice(0, 2);
      const spaces = { wordSpace: Number(wordSpace) || 0, charSpace: Number(charSpace) || 0 };
      this.#state = { ...this.#state, text: { ...this.#state.text, ...spaces } };
    }
    const reach = reachOfText(shown, this.#state, this.#pen);
    const near = this.#boxes.filter((box) => meets(box, reach));
    this.#textUnder ||= near.length > 0;
    // The glyphs of a font the file brings may reach anywhere, so what they paint with is cut under every box.
    const under = drawsOwnGlyphs(this.#file.pdf, this.#state.text.font) ? this.#boxes : near;
    const said =
      this.#pattern('fill', under, UNKNOWN_REGION) + this.#pattern('stroke', under, UNKNOWN_REGION);
    const { font } = this.#state.text;
    if (!font) {
      this.#file.ink(EVERYWHERE);
      this.#pen.known = false;
    }
    const kept =
      font && this.#file.glyphs(font, shown, this.#state, this.#pen, this.#boxes, this.#within);
    if (this.#pen.known) this.#pen.far = 0;
    if (this.#isApplied()) return;
    if (!kept) return this.#before(operation, said);
    this.#cut('glyph');
    const { charSpace, wordSpace } = this.#state.text;
    const before = { "'": 'T* ', '"': `${wordSpace} Tw ${charSpace} Tc T* ` }[word] ?? '';
    this.#put(operation, `${said}${before}[${kept}] TJ`);
  }

  #newLine(x = 0, y = -this.#state.text.leading) {
    const line = PageView.compose([1, 0, 0, 1, x, y], this.#pen.line);
    this.#pen = { ...PEN, at: line, line };
  }

  #say(operation: ContentOperation, key: SaidKey, instead: readonly SaidKey[] = []) {
    const { operands, word } = operation;
    const said: Said = { as: () => `${operands} ${word}`, names: null };
    this.#state = ContentState.saying(this.#state, key, said, instead);
  }

  /** Takes the content on by one operator. */
  #take(operation: ContentOperation): void {
    const { word } = operation;
    if (PATH_WORDS.has(word)) return this.#build(operation);
    if (word in PAINTS) return this.#paint(operation);
    if (PLAINLY_SAID.has(word)) return this.#sayPlainly(operation);
    switch (word) {
      case 'W':
      case 'W*':
        this.#built.push(operation);
        this.#clip = word;
        return;
      case 'q':
        this.#saved.push(this.#state);
        return;
      case 'Q':
        this.#state = this.#saved.pop() ?? this.#state;
        return;
      case 'cm':
        return this.#move(operation);
      case 'gs':
        return this.#set(operation);
      case 'g':
      case 'rg':
      case 'k':
        return this.#colour(operation, 'fill', ['fillSpace', 'fill']);
      case 'G':
      case 'RG':
      case 'K':
        return this.#colour(operation, 'stroke', ['strokeSpace', 'stroke']);
      case 'cs':
        return this.#space(operation, 'fill');
      case 'CS':
        return this.#space(operation, 'stroke');
      case 'sc':
      case 'scn':
        return this.#colourIn(operation, 'fill');
      case 'SC':
      case 'SCN':
        return this.#colourIn(operation, 'stroke');
      case 'sh':
        return this.#shade(operation);
      case 'Do':
        return this.#draw(operation);
      case 'BI':
        this.#inline = operation;
        return;
      case 'ID':
        if (!this.#isApplied()) this.#picture(operation, null);
        return;
      case 'BT':
        this.#pen = { ...PEN };
        return;
      case 'Td':
      case 'TD':
      case 'T*':
      case 'Tm':
        return this.#place(operation);
      case 'Tf':
        return this.#setFont(operation);
      case 'Tj':
      case 'TJ':
      case "'":
      case '"':
        return this.#text(operation);
      case 'BDC':
      case 'BMC':
        return this.#mark(operation);
      case 'EMC':
        this.#marks.pop();
        return;
      default:
        this.#unknown(operation);
    }
  }

  /** An operator no reader knows draws nothing, and may hold anything: it goes from what meets a box. */
  #unknown(operation: ContentOperation): void {
    if (DRAWS_NOTHING.has(operation.word) || this.#boxes.length === 0 || this.#isApplied()) return;
    this.#cut('unread');
    this.#put(operation, '');
  }

  #build(operation: ContentOperation): void {
    const { word, operands } = operation;
    this.#built.push(operation);
    const taken = operandsOf(operands, PATH_OPERANDS[word]!);
    if (!taken || !this.#path.take(word, taken)) this.#unread(operation);
  }

  #move(operation: ContentOperation): void {
    const matrix = operandsOf(operation.operands, 6);
    if (!matrix) return this.#unread(operation);
    this.#state = {
      ...this.#state,
      matrix: PageView.compose(matrix as unknown as PageMatrix, this.#state.matrix),
    };
  }

  /** A graphics state set by name, its soft mask cut. */
  #set(operation: ContentOperation): void {
    const set = this.#resources.dict('ExtGState', operation.names[0] ?? '');
    if (!set) return;
    const isAsked = this.#boxes.length > 0 && !this.#isApplied();
    const masked = isAsked ? this.#file.maskUnder(set, this.#state, this.#within) : null;
    if (masked) {
      const name = this.#resources.named('ExtGState', masked.state);
      this.#put(operation, `${nameWritten(name)} gs`);
      this.#changed = true;
      if (masked.isCut) this.#cut('mask');
    }
    this.#state = ContentState.setting(this.#state, set);
    const font = this.#fontOf(set);
    if (font) this.#state = { ...this.#state, text: { ...this.#state.text, ...font } };
  }

  #sayPlainly(operation: ContentOperation): void {
    const { word, operands } = operation;
    this.#say(operation, word as SaidKey);
    const value = numbersIn(operands)?.[0] ?? 0;
    this.#state = plainlySet(this.#state, word, value);
    if (word === 'Tr' && value >= CLIPPING_MODE) this.#state = { ...this.#state, open: [] };
  }

  #colour(operation: ContentOperation, which: Paint, instead: readonly SaidKey[]): void {
    this.#say(operation, which, instead);
    this.#state = { ...this.#state, [which]: PLAIN };
  }

  #space({ word, names }: ContentOperation, which: Paint): void {
    const name = names[0] ?? '';
    const value = this.#resources.value('ColorSpace', name);
    this.#state = ContentState.saying(
      { ...this.#state, [which]: PLAIN },
      `${which}Space`,
      {
        as: (as) => `${nameWritten(as || name)} ${word}`,
        names: value ? { category: 'ColorSpace', value, known: name } : null,
      },
      [which],
    );
  }

  /** A colour in the space set, or a pattern to paint with. */
  #colourIn(operation: ContentOperation, which: Paint): void {
    const { word, names, operands } = operation;
    const name = names.at(-1);
    const value = name === undefined ? undefined : this.#resources.value('Pattern', name);
    const dict = name === undefined ? null : this.#resources.dict('Pattern', name);
    if (name === undefined || !dict || !value) return this.#colour(operation, which, [which]);
    const before = operands.slice(0, operands.lastIndexOf('/')).trim();
    const held = { name, value, dict, operands: before, word };
    // A pattern is said as it paints: until then it is not known what of it lies under a box.
    if (this.#file.cuts) this.#put(operation, '');
    this.#state = ContentState.saying(
      { ...this.#state, [which]: { pattern: held, said: this.#file.cuts ? null : value } },
      which,
      {
        as: (known) => `${before} ${nameWritten(known)} ${word}`.trim(),
        names: { category: 'Pattern', value, known: name },
      },
    );
  }

  #shade(operation: ContentOperation): void {
    const shading = this.#resources.dict('Shading', operation.names[0] ?? '');
    const reach = shading && pictureBox(this.#file.pdf, shading);
    const region = this.#clipBounds();
    this.#file.ink(region);
    const paints = reach && shared(boundsUnder(reach, this.#state.matrix), region);
    if (!paints || this.#isApplied() || !this.#boxes.some((box) => meets(box, paints))) return;
    this.#put(operation, '');
    this.#cut('shading');
    this.#file.widen();
  }

  #draw(operation: ContentOperation): void {
    const stream = this.#resources.dict('XObject', operation.names[0] ?? '');
    if (!(stream instanceof PdfStream) || this.#isApplied()) return;
    const kind = stream.getName('Subtype')?.value;
    if (kind === 'Form') this.#form(operation, stream);
    else if (kind === 'Image') this.#picture(operation, stream);
    else this.#unread(operation);
  }

  /** Where the next text goes. */
  #place({ word, operands }: ContentOperation): void {
    if (word === 'T*') return this.#newLine();
    if (word === 'Tm') {
      const line = (operandsOf(operands, 6) ?? IDENTITY) as unknown as PageMatrix;
      this.#pen = { ...PEN, at: line, line };
      return;
    }
    const [x, y] = operandsOf(operands, 2) ?? [0, 0];
    if (word === 'TD')
      this.#state = { ...this.#state, text: { ...this.#state.text, leading: -y! } };
    this.#newLine(x, y);
  }

  #setFont({ names, operands }: ContentOperation): void {
    const name = names[0] ?? '';
    const value = this.#resources.value('Font', name);
    const font = this.#resources.dict('Font', name);
    const size = /\S+$/.exec(operands)?.[0] ?? '0';
    this.#state = ContentState.saying(
      { ...this.#state, text: { ...this.#state.text, font, size: Number(size) || 0 } },
      'Tf',
      {
        as: (as) => `${nameWritten(as || name)} ${size} Tf`,
        names: value ? { category: 'Font', value, known: name } : null,
      },
    );
  }

  #mark(operation: ContentOperation): void {
    const { word, operands, names } = operation;
    // What was in the file before may say so in any way; what applying drew says it in one.
    const held = names[1] === undefined ? null : this.#resources.dict('Properties', names[1]);
    const applied =
      word === 'BDC' &&
      (this.#file.cuts
        ? names.includes(APPLIED_REDACTION_KEY) || held?.has(APPLIED_REDACTION_KEY) === true
        : APPLIED_MARK.test(operands));
    const mark: OpenMark = { operation, applied, wordless: false };
    this.#marks.push(mark);
    this.#marked.push(mark);
    // Only what applying draws after this may say it is a redaction's own.
    if (this.#file.cuts && applied) this.#changed = true;
  }

  /** The content written again; as it was where nothing of it changed. */
  #written(): Read {
    if (!this.#changed || !this.#file.cuts)
      return { content: this.#content, resources: this.#own, ...this.#found() };
    for (const { operation, applied, wordless } of this.#marked) {
      if (operation.word !== 'BDC' || (!applied && !wordless)) continue;
      if (wordless) this.#tag(operation, this.#resources, this.#within.tags);
      const said = this.#markWithout(operation, this.#resources, wordless);
      if (said !== null) this.#put(operation, said);
    }
    const replaced = new ReplacedContent(this.#content);
    for (const edit of this.#edits.toSorted((a, b) => a.from - b.from || a.to - b.to))
      replaced.put(edit, edit.text);
    const bytes = replaced.bytes();
    return { content: bytes, resources: this.#resources.drawnBy(bytes), ...this.#found() };
  }

  #found(): Pick<Read, 'changed' | 'forReader' | 'textUnder'> {
    return { changed: this.#changed, forReader: this.#forReader, textUnder: this.#textUnder };
  }

  /** The font a graphics state sets, and its size; null where it sets none. */
  #fontOf(set: PdfDict): { readonly font: PdfDict | null; readonly size: number } | null {
    const pair = resolved(this.#file.pdf, set.get('Font'));
    if (!(pair instanceof PdfArray)) return null;
    const font = resolved(this.#file.pdf, pair.at(0));
    const size = resolved(this.#file.pdf, pair.at(1));
    return {
      font: font instanceof PdfDict ? font : null,
      size: size instanceof PdfNumber ? size.value : 0,
    };
  }

  /** How far a line drawn now reaches past its middle, and how far of that is cut away from a box. */
  #reachOf({ lineWidth, matrix: [a, b, c, d] }: ContentState): { whole: number; cut: number } {
    const whole = (lineWidth * Math.sqrt(Math.abs(a * d - b * c))) / 2;
    return { whole, cut: Math.max(whole - PDF_REDACTION_STROKE_SLACK_PT, 0) };
  }

  /** Remembers marked content the structure tree may say in words. */
  #tag({ operands, names }: ContentOperation, resources: StreamResources, tags: number | null) {
    if (tags === null) return;
    const held = names[1] === undefined ? null : resources.dict('Properties', names[1]);
    const named = held && resolved(this.#file.pdf, held.get('MCID'));
    const inline = /\/MCID\s+(\d+)/.exec(operands)?.[1];
    const number = named instanceof PdfNumber ? named.value : inline && Number(inline);
    if (typeof number !== 'number') return;
    const marked = this.#file.tagged.get(tags) ?? new Set();
    this.#file.tagged.set(tags, marked.add(number));
  }

  /** A mark on content without the words it says of it, and without a claim to be a redaction's own; null as it is. */
  #markWithout(
    operation: ContentOperation,
    resources: StreamResources,
    wordless: boolean,
  ): string | null {
    const keys = new Set([...APPLIED, ...(wordless ? CONTENT_WORDS : [])]);
    const { operands, names, word } = operation;
    if (operands.includes('<<')) {
      const left = withoutEntries(operands, keys);
      return left === operands ? null : `${left} ${word}`;
    }
    const [tag, name] = names;
    const held = name === undefined ? null : resources.dict('Properties', name);
    if (!held || ![...held.keys()].some((key) => keys.has(key.value))) return null;
    const left = held.clone();
    for (const key of keys) left.delete(key);
    return `${nameWritten(tag!)} ${nameWritten(resources.named('Properties', this.#file.pdf.register(left)))} ${word}`;
  }
}
