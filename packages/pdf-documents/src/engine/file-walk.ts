// The walk over everything a PDF file leads to from its catalogue, by what a file is made of (file-grammar.ts): what a
// reader sees or uses is passed, what a row of Remove hidden information takes is found for it, and what is neither is
// data LiveDoc does not know. One walk for the search, the removal and the check after it, so that none looks at less
// than another (docs/specs/035-pdf-documents/redaction-and-protection.md "What each row reads and removes").
import {
  PdfArray,
  PdfDict,
  PdfNull,
  PdfStream,
  PdfString,
  type PDF,
  type PdfObject,
} from '@libpdf/core';
import type { HiddenKind } from '../hidden-information';
import { CHOSEN, DICTIONARIES, STREAM_ENTRIES, type Shape } from './file-grammar';
import { inherited } from './inherited';
import { resolved } from './page-content';
import { reachedFrom } from './reached-objects';

/** The row of what the walk does not know. */
export const UNKNOWN_ROW: HiddenKind = 'otherData';

/** One entry of a dictionary, or item of a list, that a row takes. */
export type WalkFinding = {
  readonly row: HiddenKind;
  readonly owner: PdfDict | PdfArray;
  /** The entry's name, or the item's place in its list. */
  readonly at: string | number;
  /** Whether the item before it in its list is its name, as in a name tree. */
  readonly paired: boolean;
  readonly value: PdfObject;
  /** The page it was reached through; null where that was none. */
  readonly page: number | null;
};

/** What a content is drawn as: a mark's look is the mark's row's, and a form may be one too. */
export type ContentRole = 'page' | 'form' | 'mask' | 'pattern' | 'glyph' | 'look';

/** A stream of content: what holds it, a page, a form, a tiling pattern or a glyph, and what it draws with. */
export type ContentHeld = {
  readonly holder: PdfDict;
  /** The resources it says for itself; null where it takes those of what draws it. */
  readonly resources: PdfDict | null;
  readonly as: ReadonlySet<ContentRole>;
  readonly page: number | null;
};

export type FileWalk = {
  readonly contents: readonly ContentHeld[];
  /** Every list of resources content draws with, but the form's own, which a reader draws fields' looks with. */
  readonly resources: ReadonlySet<PdfDict>;
  /** Programs in the page description's own language, which may hold comments: functions and character maps. */
  readonly programs: ReadonlySet<PdfStream>;
  readonly findings: readonly WalkFinding[];
  /** Ways back to what the file leads to by no other way: what is gone from it, and would stay in its bytes. */
  readonly loose: readonly WalkFinding[];
  /** Every dictionary and stream the file leads to, what rows take among them. */
  readonly seen: ReadonlySet<PdfObject>;
};

type Step = Omit<WalkFinding, 'row'> & { readonly shape: Shape };

const CATALOGUE: Shape = { is: 'dict', of: 'Catalogue' };
const LIMITS: Shape = { is: 'text' };

/** ISO 32000-2, 7.10.5: a function given as a program. */
const PROGRAM_FUNCTION = 4;
const isProgram = (value: PdfDict): boolean =>
  value.getNumber('FunctionType')?.value === PROGRAM_FUNCTION;

const isStream = (value: PdfObject): value is PdfStream => value instanceof PdfStream;

class Walker {
  readonly findings: WalkFinding[] = [];
  readonly loose: WalkFinding[] = [];
  readonly seen = new Set<PdfObject>();
  readonly #contents = new Map<PdfDict, ContentHeld>();
  readonly #resources = new Set<PdfDict>();
  readonly #programs = new Set<PdfStream>();
  readonly #pdf: PDF;
  readonly #ways: Step[] = [];
  readonly #waiting: Step[] = [];
  /** What each value was read as, so that each is read once as each. */
  readonly #read = new Map<PdfObject, Set<string | Shape>>();
  readonly #pages = new Map<PdfObject, number>();

  constructor(pdf: PDF) {
    this.#pdf = pdf;
    pdf.getPages().forEach((page, index) => this.#pages.set(page.dict, index));
  }

  walk(): FileWalk {
    const catalogue = this.#pdf.getCatalog();
    const top = { owner: catalogue, at: '', paired: false, page: null };
    this.#waiting.push({ ...top, value: catalogue, shape: CATALOGUE });
    while (this.#waiting.length > 0) this.#step(this.#waiting.pop()!);
    for (const way of this.#ways)
      if (!this.seen.has(resolved(this.#pdf, way.value)!))
        this.loose.push(found(way, 'earlierSaves'));
    return {
      findings: this.findings,
      loose: this.loose,
      seen: this.seen,
      contents: [...this.#contents.values()],
      resources: this.#resources,
      programs: this.#programs,
    };
  }

  #isFirst(value: PdfObject, as: string | Shape): boolean {
    const read = this.#read.get(value) ?? new Set();
    this.#read.set(value, read);
    if (read.has(as)) return false;
    read.add(as);
    return true;
  }

  /** Whether a value holds only names, numbers and the like, in lists or not; and strings, where `words`. */
  #isBare(value: PdfObject, words: boolean, within: readonly PdfObject[] = []): boolean {
    if (value instanceof PdfDict) return false;
    if (value instanceof PdfString) return words;
    if (!(value instanceof PdfArray)) return true;
    return (
      !within.includes(value) &&
      value.toArray().every((each) => {
        const read = resolved(this.#pdf, each);
        return !read || this.#isBare(read, words, [...within, value]);
      })
    );
  }

  /** Whether `value` is of a shape, as far as that is told before it is read. */
  #takes(shape: Shape, value: PdfObject): boolean {
    if (shape.is === 'plain' || shape.is === 'text')
      return this.#isBare(value, shape.is === 'text');
    if (shape.is === 'list') return value instanceof PdfArray;
    if (shape.is === 'map' || shape.is === 'tree')
      return value instanceof PdfDict && !isStream(value);
    if (shape.is === 'back') return value instanceof PdfDict;
    if (shape.is !== 'dict') return true;
    if (!(value instanceof PdfDict)) return false;
    if (shape.of === 'Function') return value.has('FunctionType');
    if (shape.of === 'StructureNotes') return value.getName('O')?.value === 'UserProperties';
    const stream = DICTIONARIES[shape.of]?.stream;
    return stream === 'maybe' || isStream(value) === (stream === 'always');
  }

  #unknown(step: Step): void {
    this.findings.push(found(step, UNKNOWN_ROW));
    this.#passOver(step.value);
  }

  /** All a value leads to, seen as it is, whatever it holds. */
  #passOver(value: PdfObject): void {
    for (const each of reachedFrom(this.#pdf, value, (_, key) => key !== 'Parent' && key !== 'P'))
      if (each instanceof PdfDict) this.seen.add(each);
  }

  #step(step: Step): void {
    const { shape } = step;
    const value = resolved(this.#pdf, step.value);
    if (!value || value instanceof PdfNull) return;
    if (shape.is === 'row') {
      this.findings.push(found(step, shape.row));
      this.#passOver(value);
      return;
    }
    if (shape.is === 'all') {
      this.#passOver(value);
      return;
    }
    if (this.#isBare(value, shape.is === 'text')) return;
    if (shape.is === 'either') {
      const taken = shape.of.find((each) => this.#takes(each, value));
      if (taken) this.#step({ ...step, shape: taken });
      else this.#unknown(step);
    } else if (shape.is === 'list') this.#list(step, value, shape.of);
    else if (!this.#takes(shape, value)) this.#unknown(step);
    else if (shape.is === 'back') this.#ways.push(step);
    else if (shape.is === 'dict') this.#dictionary(step, value as PdfDict, shape.of);
    else if (shape.is === 'map') {
      this.seen.add(value);
      if (this.#isFirst(value, shape))
        for (const [key, each] of value as PdfDict)
          this.#next(step, value as PdfDict, key.value, each, shape.of);
    } else if (shape.is === 'tree') this.#tree(step, value as PdfDict, shape);
  }

  #next(
    { page }: Pick<Step, 'page'>,
    owner: PdfDict | PdfArray,
    at: string | number,
    value: PdfObject,
    shape: Shape,
    paired = false,
  ): void {
    this.#waiting.push({ owner, at, value, shape, paired, page });
  }

  #list(step: Step, value: PdfObject, of: Shape): void {
    if (!(value instanceof PdfArray)) {
      this.#step({ ...step, shape: of });
      return;
    }
    if (!this.#isFirst(value, of)) return;
    value.toArray().forEach((each, at) => this.#next(step, value, at, each, of));
  }

  #dictionary(step: Step, value: PdfDict, of: string): void {
    const name = CHOSEN[of]?.(value.getName('Type')?.value, (key) => value.has(key)) ?? of;
    const known = DICTIONARIES[name];
    if (!known) throw new Error(`no such kind of dictionary: ${name}`);
    this.seen.add(value);
    if (!this.#isFirst(value, name)) return;
    const page = name === 'Page' ? (this.#pages.get(value) ?? null) : step.page;
    this.#note(value, name, step.owner, page);
    for (const [{ value: key }, each] of value) {
      const shape =
        known.entries[key] ?? (isStream(value) ? STREAM_ENTRIES[key] : undefined) ?? known.others;
      if (shape) this.#next({ page }, value, key, each, shape);
      else
        this.#unknown({ owner: value, at: key, value: each, shape: LIMITS, paired: false, page });
    }
  }

  #streamOf(value: PdfObject | undefined): PdfStream | undefined {
    const read = resolved(this.#pdf, value);
    return read instanceof PdfStream ? read : undefined;
  }

  /** What a dictionary means for the content the file draws. */
  #note(value: PdfDict, name: string, owner: PdfDict | PdfArray, page: number | null): void {
    const held = (holder: PdfObject | undefined, as: ContentRole, own = holder): void => {
      if (!(holder instanceof PdfDict)) return;
      const read = resolved(this.#pdf, inherited(this.#pdf, own as PdfDict, 'Resources'));
      const known = this.#contents.get(holder);
      this.#contents.set(holder, {
        holder,
        resources: read instanceof PdfDict ? read : (known?.resources ?? null),
        as: new Set([...(known?.as ?? []), as]),
        page: known?.page ?? page,
      });
    };
    if (name === 'Page') held(value, 'page');
    else if (name === 'Drawing' && value.getName('Subtype')?.value === 'Form') held(value, 'form');
    else if (name === 'Pattern' && isStream(value)) held(value, 'pattern');
    else if (name === 'SoftMask') held(this.#streamOf(value.get('G')), 'mask');
    else if (name === 'Appearances')
      for (const [, look] of value) {
        const states = resolved(this.#pdf, look);
        if (states && isStream(states)) held(states, 'look');
        else if (states instanceof PdfDict)
          for (const [, state] of states) held(this.#streamOf(state), 'look');
      }
    else if (name === 'Font') {
      const glyphs = resolved(this.#pdf, value.get('CharProcs'));
      if (glyphs instanceof PdfDict)
        for (const [, glyph] of glyphs) held(this.#streamOf(glyph), 'glyph', value);
    } else if (name === 'Resources') {
      if (!(owner instanceof PdfDict && owner.has('Fields'))) this.#resources.add(value);
    } else if (isStream(value) && (name === 'CharacterMap' || isProgram(value)))
      this.#programs.add(value);
  }

  /** ISO 32000-2, 7.9.6 and 7.9.7: a tree's names or numbers, each before its value, and the trees below. */
  #tree(step: Step, value: PdfDict, shape: Shape & { is: 'tree' }): void {
    this.seen.add(value);
    if (!this.#isFirst(value, shape)) return;
    for (const [{ value: key }, each] of value) {
      const held = resolved(this.#pdf, each);
      if (key === 'Kids') this.#next(step, value, key, each, { is: 'list', of: shape });
      else if ((key === 'Names' || key === 'Nums') && held instanceof PdfArray)
        held.toArray().forEach((item, at) => {
          if (at % 2 === 1) this.#next(step, held, at, item, shape.of, true);
          else this.#next(step, held, at, item, LIMITS);
        });
      else if (key === 'Limits' || key === 'Type') this.#next(step, value, key, each, LIMITS);
      else this.#unknown({ ...step, owner: value, at: key, value: each, paired: false });
    }
  }
}

const found = ({ owner, at, paired, value, page }: Step, row: HiddenKind): WalkFinding => ({
  row,
  owner,
  at,
  paired,
  value,
  page,
});

/** Everything `pdf` leads to from its catalogue, by what is known of it. */
export const walkFile = (pdf: PDF): FileWalk => new Walker(pdf).walk();

/** Takes what was found out of the dictionaries and lists that hold it. */
export function takeFindings(findings: readonly WalkFinding[]): void {
  const pairs = new Map<PdfArray, Set<number>>();
  for (const { owner, at, paired } of findings)
    if (owner instanceof PdfDict) owner.delete(at as string);
    else if (paired) pairs.set(owner, (pairs.get(owner) ?? new Set()).add(at as number));
    // A list's items keep their places: a list of tags is read by them.
    else owner.set(at as number, PdfNull.instance);
  for (const [list, places] of pairs)
    for (const at of [...places].toSorted((a, b) => b - a)) {
      list.remove(at);
      list.remove(at - 1);
    }
}
