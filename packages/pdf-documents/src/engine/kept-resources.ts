// A page's resources made ready for the reader to write the page anew (docs/specs/035-pdf-documents/saving.md "A page
// written anew"): lists of the page's own, where the file shares them with a form or another page; what borrows from
// them lent its own (borrowed-resources.ts); each pattern and shading written in place made an object, which the reader
// names by its number; and the graphics states made whole (whole-states.ts). One for every page that names the same;
// left as the file has them where they hold nothing the reader would lose.
import {
  PdfArray,
  PdfBool,
  PdfDict,
  PdfName,
  PdfNumber,
  PdfRef,
  PdfStream,
  type PDF,
  type PdfObject,
} from '@libpdf/core';
import type { PageMatrix } from '../engine-contract';
import type { Box } from '../mark';
import { PageView } from '../page-view';
import { copyOf, namesOf, type ResourceLender } from './borrowed-resources';
import type { MasksHeld } from './clips-by-words';
import { written } from './content-operations';
import { IDENTITY } from './object-matrix';
import { resolved } from './page-content';
import { arrayOf, numbersOf } from './scale-annotations';
import type { StatesHeld } from './whole-states';

/** The resources a direct entry of which the reader writes no reference to. */
const OWN_OBJECTS = ['Pattern', 'Shading'] as const;
/** What a graphics state of LiveDoc's own is named in a page's resources, before its number. */
const STATE_NAME = 'LdState';
/** The colour spaces the reader writes: the device's, and one with a profile, which it names again. */
const WRITTEN_SPACES: ReadonlySet<string> = new Set([
  'DeviceGray',
  'DeviceRGB',
  'DeviceCMYK',
  'ICCBased',
]);

/** Whether the reader writes a colour of a space. */
function writes(pdf: PDF, value: PdfObject): boolean {
  const space = resolved(pdf, value);
  const [family, base] =
    space instanceof PdfArray
      ? [resolved(pdf, space.at(0)), space.at(1)]
      : [space, undefined as PdfObject | undefined];
  if (!(family instanceof PdfName)) return true;
  // A pattern with colours of its own names no space; one painted in a colour names that colour's.
  return family.value === 'Pattern' ? base === undefined : WRITTEN_SPACES.has(family.value);
}

/** The entries of a kind among resources; null where they have none. */
export const entriesOf = (pdf: PDF, resources: PdfDict, category: string): PdfDict | null => {
  const read = resolved(pdf, resources.get(category));
  return read instanceof PdfDict ? read : null;
};

/** The keys of a graphics state the reader writes as an operator. */
const LINE_KEYS = ['LW', 'LC', 'LJ', 'D'] as const;
/** What a graphics state's own dictionary says of itself, never of what is drawn. */
const STATE_TYPE = 'Type';

/** Content as bytes, each character one: a string in it may hold any byte. */
const latin = (text: string): Uint8Array => Uint8Array.from(text, (char) => char.charCodeAt(0));

/** A page's resources made ready for the reader, for every page that shares them. */
export class KeptResources {
  readonly #pdf: PDF;
  readonly #dict: PdfDict;
  readonly #states = new Map<string, string>();
  readonly #masks = new Map<string, PdfDict>();
  readonly #clips = new Map<string, string>();
  readonly #direct = new Map<PdfObject, number>();
  #ref: PdfRef | null = null;
  #changed: boolean;
  /** The names of its colour spaces the reader writes no colour of. */
  readonly unwritten: ReadonlySet<string>;

  /** `named`: the resources as the page names them, by a reference or in place. */
  constructor(pdf: PDF, named: PdfObject, resources: PdfDict, lender: ResourceLender) {
    this.#pdf = pdf;
    const lent = lender.lent(resources);
    this.#dict = lent.clone();
    this.#changed = lent !== resources || named instanceof PdfRef;
    // The reader takes what the page no longer names out of these, wherever else in the file they are named.
    for (const [category, value] of resources) {
      const entries = this.entries(category.value);
      if (!(value instanceof PdfRef) || !entries) continue;
      this.#dict.set(category, entries.clone());
      this.#changed = true;
    }
    for (const category of OWN_OBJECTS) {
      const entries = this.entries(category);
      if (!entries || ![...entries].some(([, value]) => value instanceof PdfDict)) continue;
      const own = entries.clone();
      for (const [name, value] of entries)
        if (value instanceof PdfDict) own.set(name, pdf.register(value));
      this.#dict.set(category, own);
      this.#changed = true;
    }
    this.unwritten = new Set(
      [...(this.entries('ColorSpace') ?? [])].flatMap(([name, space]) =>
        writes(pdf, space) ? [] : [name.value],
      ),
    );
  }

  entries(category: string): PdfDict | null {
    return entriesOf(this.#pdf, this.#dict, category);
  }

  /** The resources as an object of the file; null where they are as the file has them. */
  get ref(): PdfRef | null {
    return this.#changed ? (this.#ref ??= this.#pdf.register(this.#dict)) : null;
  }

  /** The graphics states among them, each made whole as an object of its own (whole-states.ts). */
  readonly states: StatesHeld<PdfObject> = {
    entries: (name) => {
      const state = this.#state(name);
      if (!state) return null;
      const said: ReadonlySet<string> = new Set([...LINE_KEYS, STATE_TYPE]);
      return new Map(
        [...state].flatMap(([key, value]) => (said.has(key.value) ? [] : [[key.value, value]])),
      );
    },
    operators: (name) => {
      const state = this.#state(name);
      const number = (key: string): number | null => {
        const value = resolved(this.#pdf, state?.get(key));
        return value instanceof PdfNumber ? value.value : null;
      };
      const [width, cap, join] = [number('LW'), number('LC'), number('LJ')];
      const line = resolved(this.#pdf, state?.get('D'));
      const dashes = line instanceof PdfArray ? numbersOf(this.#pdf, line.at(0)) : null;
      const phase = line instanceof PdfArray ? resolved(this.#pdf, line.at(1)) : undefined;
      return [
        ...(width === null ? [] : [`${written(width)} w `]),
        ...(cap === null ? [] : [`${cap} J `]),
        ...(join === null ? [] : [`${join} j `]),
        ...(dashes
          ? [
              `[${dashes.map(written).join(' ')}] ${written(phase instanceof PdfNumber ? phase.value : 0)} d `,
            ]
          : []),
      ].join('');
    },
    value: (key, operand) =>
      key === 'RI' ? PdfName.of(operand.slice(1)) : PdfNumber.of(Number(operand) || 0),
    isMask: (value) => this.#groupOf(value) !== null,
    placed: (value, matrix) => {
      const key = `${this.#identity(value)} ${matrix.join(' ')}`;
      const known = this.#masks.get(key);
      if (known) return known;
      const group = this.#groupOf(value)!;
      const seen = copyOf(group);
      const own = numbersOf(this.#pdf, group.get('Matrix'));
      const from = own?.length === 6 ? (own as unknown as PageMatrix) : IDENTITY;
      seen.set(
        'Matrix',
        new PdfArray(PageView.compose(from, matrix).map((each) => PdfNumber.of(each))),
      );
      const mask = copyOf(resolved(this.#pdf, value) as PdfDict);
      mask.set('G', this.#pdf.register(seen));
      this.#masks.set(key, mask);
      return mask;
    },
    named: (entries) => {
      const key = [...entries]
        .map(([name, value]) => `${name}=${this.#identity(value)}`)
        .sort()
        .join(' ');
      const known = this.#states.get(key);
      if (known) return known;
      const all = this.entries('ExtGState')?.clone() ?? new PdfDict();
      let at = this.#states.size;
      while (all.has(`${STATE_NAME}${at}`)) at += 1;
      const name = `${STATE_NAME}${at}`;
      const state = PdfDict.of({ [STATE_TYPE]: PdfName.of('ExtGState') });
      for (const [entry, value] of entries) state.set(entry, value);
      all.set(name, this.#pdf.register(state));
      this.#dict.set('ExtGState', all);
      this.#states.set(key, name);
      this.#changed = true;
      return name;
    },
  };

  /** The soft masks among its states, and one more for each clip that words make (clips-by-words.ts). */
  readonly masks: MasksHeld = {
    maskOf: (name) => {
      const mask = this.#state(name)?.get('SMask');
      if (mask === undefined) return null;
      return this.#groupOf(mask) ? 'set' : 'none';
    },
    seenWhere: (content, bounds) => {
      const key = `${bounds.join(' ')}\n${content}`;
      const known = this.#clips.get(key);
      if (known) return known;
      const mask = PdfDict.of({
        Type: PdfName.of('Mask'),
        S: PdfName.of('Alpha'),
        G: this.#pdf.register(this.#group(content, bounds)),
      });
      const name = this.states.named(new Map([['SMask', mask]]));
      this.#clips.set(key, name);
      return name;
    },
  };

  /** A transparency group that draws `content`, with what it names of these resources. */
  #group(content: string, bounds: Box): PdfStream {
    const drawn = latin(content);
    const resources = new PdfDict();
    for (const category of ['Font', 'ExtGState']) {
      const entries = this.entries(category);
      const own = new PdfDict();
      for (const name of namesOf(drawn)) {
        const value = entries?.get(name);
        if (value !== undefined) own.set(name, value);
      }
      if (own.size > 0) resources.set(category, own);
    }
    return new PdfStream(
      PdfDict.of({
        Type: PdfName.of('XObject'),
        Subtype: PdfName.of('Form'),
        BBox: arrayOf(bounds),
        Group: PdfDict.of({ S: PdfName.of('Transparency') }),
        Resources: resources,
      }),
      drawn,
    );
  }

  #state(name: string): PdfDict | null {
    const state = resolved(this.#pdf, this.entries('ExtGState')?.get(name));
    return state instanceof PdfDict ? state : null;
  }

  /** The group a soft mask is seen through; null for a value that is no soft mask. */
  #groupOf(value: PdfObject): PdfStream | null {
    const mask = resolved(this.#pdf, value);
    const group = mask instanceof PdfDict ? resolved(this.#pdf, mask.get('G')) : undefined;
    return group instanceof PdfStream ? group : null;
  }

  /** What a value is, so two states that set the same are one. */
  #identity(value: PdfObject): string {
    if (value instanceof PdfRef) return `${value.objectNumber}:${value.generation}`;
    if (value instanceof PdfNumber || value instanceof PdfBool) return String(value.value);
    if (value instanceof PdfName) return `/${value.value}`;
    const known = this.#direct.get(value) ?? this.#direct.size;
    this.#direct.set(value, known);
    return `direct:${known}`;
  }
}
