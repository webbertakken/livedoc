// What a PDF asks of whoever reads it, counted from its bytes before the engine has them (docs/specs/035-pdf-documents/
// performance.md "What a file asks for"): a walk over what its pages name, each thing once and its answer remembered,
// never over what they draw. Where a file may be read in two ways, the one that asks for more is counted.
import { AskBudget, AsksTooMuch, type PdfAskCeilings, type PdfAskedOf } from './budget';
import { drawingOf, type ContentNames } from './content';
import { FileObjects, type Written } from './objects';
import { filtersOf } from './unpack';
import { isDict, isList, nameOf, Ref, type Dict, type Value } from './values';

/** What a file asks for, within the ceilings. */
export type PdfAsks = {
  readonly objects: number;
  readonly pages: number;
  readonly unpacked: number;
  /** Of the page that draws the most, and of all: bytes of content, each form as often as it is drawn. */
  readonly pageContent: number;
  readonly fileContent: number;
  /** Whether the file is encrypted, so its streams were counted as they lie: an open copy is what must be counted. */
  readonly encrypted: boolean;
  /** Whether it writes an object more than once, of which the last was counted. */
  readonly rewritten: boolean;
  /** The content of the page held in that object. */
  readonly content: (page: number) => number;
  /** The work of drawing the page held in that object, in units; past the ceiling where it asks too much. */
  readonly drawing: (page: number) => number;
};

export type PdfAsksRead =
  | { readonly ok: true; readonly asks: PdfAsks }
  | { readonly ok: false; readonly what: PdfAskedOf; readonly found: number };

// The work of drawing, in units of about 4 ns on the developer workstation (performance.md "What a file asks for").
const BYTE = 100;
const PAINT = 1_250;
/** The pixels of a page as a preview draws it, each of which a shading, a mask or a pattern may fill. */
const PAGE_PIXELS = 3_000_000;
const PAGE_POINTS = 500_000;
const PATTERN_TILE = 45;
/** A shading along a line or a circle, over a third of a page: most are clipped to a small shape. */
const SHADING = 1_000_000;
const MESH_BYTE = 1_000;
/** The steps a shading along a line or a circle works its colours out in. */
const SHADING_STEPS = 256;
const FUNCTION_BYTES_A_STEP = 4;
const SLOW_PICTURE_BYTE = 25;
const SLOW_PICTURES = new Set(['JPXDecode', 'JBIG2Decode']);

/** The engine reads forms in forms forty deep; past this, nothing honest is. */
const DEEPEST = 64;
/** What draws itself through another has no end. */
const ENDLESS = Number.POSITIVE_INFINITY;

type Cost = { readonly content: number; readonly paints: number; readonly work: number };
const NOTHING: Cost = { content: 0, paints: 0, work: 0 };

/** Something drawn by name: its cost, worked out once. */
type Piece = { cost: Cost | null; working: boolean; readonly read: (depth: number) => Cost };

const greatest = (numbers: readonly number[]): number =>
  numbers.reduce((greater, one) => Math.max(greater, one), 0);

const most = (costs: readonly Cost[]): Cost => ({
  content: greatest(costs.map((cost) => cost.content)),
  paints: greatest(costs.map((cost) => cost.paints)),
  work: greatest(costs.map((cost) => cost.work)),
});

/** `cost`, `count` times. None of what has no end is nothing: as a product it is no number, which passes every ceiling. */
const times = (count: number, cost: number): number => (count > 0 ? count * cost : 0);

const number = (value: Value | undefined): number => (typeof value === 'number' ? value : 0);

class Counting {
  private readonly budget: AskBudget;
  private readonly file: FileObjects;
  private readonly pieces = new Map<string, Piece>();
  private readonly unpackedOnce = new Set<number>();
  private readonly functions = new Map<number, number>();
  private readonly pageCosts = new Map<number, Cost>();
  private readonly resourceIds = new Map<Dict, number>();
  private encrypted = false;

  constructor(bytes: Uint8Array, ceilings: PdfAskCeilings) {
    this.budget = new AskBudget(ceilings, bytes.length);
    this.file = new FileObjects(bytes, this.budget);
  }

  whole(): PdfAsks {
    const { file } = this;
    const pages = new Set<number>();
    const trees: Dict[] = [];
    const forms: Value[] = [];
    // What the object streams hold is found first: a number may be written in the file and in one of them.
    for (const object of [...file.numbers()])
      file.writings(object).forEach((one) => file.hold(one));
    for (const object of file.numbers())
      for (const { value } of file.writings(object)) {
        if (!isDict(value)) continue;
        const type = nameOf(file.one(value.get('Type')));
        if (type === 'XRef') this.unpackOnce(object);
        if (value.has('Encrypt')) this.encrypted = true;
        if (type === 'Catalog' || value.has('Pages')) {
          for (const tree of file.every(value.get('Pages'))) if (isDict(tree)) trees.push(tree);
          for (const form of file.every(value.get('AcroForm'))) if (isDict(form)) forms.push(form);
        }
      }
    if (!this.encrypted) this.encrypted = holdsEncrypt(file.bytes);
    let counted = 0;
    for (const tree of trees)
      counted = Math.max(counted, this.leaves(tree, 'Kids', 'pages', pages));
    for (const form of forms) this.leaves(form as Dict, 'Fields', 'objects', null);
    let pageContent = 0;
    let fileContent = 0;
    for (const page of pages) {
      const { content } = this.page(page);
      this.budget.hold('page-content', content);
      pageContent = Math.max(pageContent, content);
      fileContent += content;
      this.budget.hold('file-content', fileContent);
    }
    return {
      objects: file.count,
      pages: counted,
      unpacked: this.budget.unpackedBytes,
      pageContent,
      fileContent,
      encrypted: this.encrypted,
      rewritten: file.rewritten,
      content: (page) => this.page(page).content,
      drawing: (page) => this.page(page).work,
    };
  }

  /**
   * How many leaves the tree under `root` has when walked, each kid as often as it is named; the objects that are
   * leaves go into `found`. A node inside itself has none: every reader stops there.
   */
  private leaves(
    root: Dict,
    kidsOf: 'Kids' | 'Fields',
    what: 'pages' | 'objects',
    found: Set<number> | null,
  ): number {
    const { file, budget } = this;
    const counts = new Map<number, number>();
    const kids = (node: Dict, key: string): readonly Value[] =>
      file.every(node.get(key)).flatMap((list) => (isList(list) ? list : []));
    type Step = {
      readonly object: number;
      readonly kids: readonly Value[];
      next: number;
      sum: number;
    };
    const stack: Step[] = [{ object: -1, kids: kids(root, kidsOf), next: 0, sum: 0 }];
    const said = (node: Dict) => {
      // The engine takes the number a tree says it holds as it says it.
      if (what === 'pages') budget.hold('pages', number(file.one(node.get('Count'))));
    };
    said(root);
    if (what === 'pages' && !root.has('Kids')) return 0;
    for (;;) {
      const step = stack.at(-1)!;
      if (step.next >= step.kids.length) {
        stack.pop();
        const parent = stack.at(-1);
        const sum = Math.max(1, step.sum);
        if (!parent) return step.sum;
        counts.set(step.object, sum);
        parent.sum += sum;
        budget.hold(what, parent.sum);
        continue;
      }
      const kid = step.kids[step.next++]!;
      const object = kid instanceof Ref ? kid.object : -1;
      const known = object >= 0 ? counts.get(object) : undefined;
      if (known !== undefined) {
        step.sum += known;
        budget.hold(what, step.sum);
        continue;
      }
      const under: Value[] = [];
      let leaf = false;
      for (const node of file.every(kid)) {
        if (!isDict(node)) continue;
        said(node);
        if (node.has('Kids')) under.push(...kids(node, 'Kids'));
        else leaf = true;
        if (object >= 0 && (leaf || node.has('Contents'))) found?.add(object);
      }
      if (under.length === 0) {
        step.sum += 1;
        budget.hold(what, step.sum);
        if (object >= 0) counts.set(object, 1);
        continue;
      }
      if (object >= 0) counts.set(object, 0);
      stack.push({ object, kids: under, next: 0, sum: 0 });
    }
  }

  /** What the page held in `object` asks for; nothing is drawn of an object that is no page. */
  private page(object: number): Cost {
    const known = this.pageCosts.get(object);
    if (known) return known;
    const cost = most(
      this.file
        .writings(object)
        .flatMap(({ value }) => (isDict(value) ? [this.pageCost(value)] : [])),
    );
    this.pageCosts.set(object, cost);
    return cost;
  }

  private pageCost(page: Dict): Cost {
    const { file } = this;
    const resources = this.inherited(page);
    const runs: Written[] = [];
    for (const contents of file.every(page.get('Contents')))
      for (const one of isList(contents) ? contents : [page.get('Contents')!])
        if (one instanceof Ref) runs.push(...file.writings(one.object));
    // Each run is unpacked as it is come to, so a page that names one stream a million times ends at its ceiling.
    const { budget } = this;
    let length = 0;
    const unpackedRuns = function* (): Generator<Uint8Array> {
      let last: Written | null = null;
      let bytes = new Uint8Array(0);
      for (const run of runs) {
        if (run !== last) bytes = new Uint8Array(file.unpacked(run));
        last = run;
        length += bytes.length + 1;
        budget.hold('page-content', length);
        yield bytes;
      }
    };
    const own = this.drawn(unpackedRuns(), resources, 0);
    let { content, paints, work } = own;
    for (const annotations of file.every(page.get('Annots')))
      if (isList(annotations))
        for (const annotation of annotations) {
          const look = this.annotation(annotation, resources);
          content += look.content;
          paints += look.paints;
          work += look.work;
        }
    return { content, paints, work };
  }

  private inherited(page: Dict): Dict | null {
    let at: Dict | null = page;
    for (let up = 0; at && up < DEEPEST; up += 1) {
      const resources = this.file.one(at.get('Resources'));
      if (isDict(resources)) return resources;
      const parent = this.file.one(at.get('Parent'));
      at = isDict(parent) ? parent : null;
    }
    return null;
  }

  /** The heaviest of the looks a mark or a field has. */
  private annotation(annotation: Value, resources: Dict | null): Cost {
    const key = annotation instanceof Ref ? `a${annotation.object}` : null;
    return this.costOf(
      this.piece(key, () => {
        const looks: Cost[] = [];
        for (const mark of this.file.every(annotation)) {
          if (!isDict(mark)) continue;
          const shown = this.file.one(mark.get('AP'));
          if (!isDict(shown)) continue;
          for (const look of shown.values()) {
            const states = this.file.one(look);
            const each =
              isDict(states) && !(look instanceof Ref && this.isStream(look))
                ? [...states.values()]
                : [look];
            for (const one of each)
              if (one instanceof Ref) looks.push(this.costOf(this.form(one, resources), 1));
          }
        }
        const cost = most(looks);
        return { ...cost, paints: cost.paints + 1, work: cost.work + PAINT };
      }),
      0,
    );
  }

  private isStream(ref: Ref): boolean {
    return this.file.writings(ref.object).some(({ packed }) => packed !== null);
  }

  private piece(key: string | null, read: (depth: number) => Cost): Piece {
    const known = key === null ? undefined : this.pieces.get(key);
    if (known) return known;
    const made: Piece = { cost: null, working: false, read };
    if (key !== null) this.pieces.set(key, made);
    return made;
  }

  private costOf(piece: Piece | null, depth: number): Cost {
    if (!piece) return NOTHING;
    if (piece.cost) return piece.cost;
    if (piece.working || depth > DEEPEST)
      return { content: ENDLESS, paints: ENDLESS, work: ENDLESS };
    piece.working = true;
    const cost = piece.read(depth);
    piece.working = false;
    piece.cost = cost;
    return cost;
  }

  /** The number of a set of resources: a form with none of its own draws from whoever draws it. */
  private resourcesId(resources: Dict | null): number {
    if (!resources) return 0;
    const known = this.resourceIds.get(resources);
    if (known !== undefined) return known;
    const id = this.resourceIds.size + 1;
    this.resourceIds.set(resources, id);
    return id;
  }

  /** What draws from a content stream of its own: a form, a pattern's cell, a glyph, a mask's group. */
  private form(ref: Ref, around: Dict | null): Piece {
    const own = this.file
      .writings(ref.object)
      .some(({ value }) => isDict(value) && value.has('Resources'));
    const key = own ? `f${ref.object}` : `f${ref.object}/${this.resourcesId(around)}`;
    return this.piece(key, (depth) => {
      const written = this.file.writings(ref.object).filter(({ packed }) => packed !== null);
      return most(
        written.map((form) => {
          const resources = this.file.one((form.value as Dict).get('Resources'));
          return this.drawn(
            [this.file.unpacked(form)],
            isDict(resources) ? resources : around,
            depth,
          );
        }),
      );
    });
  }

  private xObject(value: Value | undefined, around: Dict | null): Piece | null {
    if (!(value instanceof Ref)) return null;
    const isForm = this.file
      .writings(value.object)
      .some(
        ({ value: written }) =>
          isDict(written) && nameOf(this.file.one(written.get('Subtype'))) !== 'Image',
      );
    if (isForm) return this.form(value, around);
    return this.piece(`i${value.object}`, () =>
      most(
        this.file.writings(value.object).map(({ value: written }) => ({
          content: 0,
          paints: 1,
          work: isDict(written) ? this.picture(written, true) : 0,
        })),
      ),
    );
  }

  /** The work of a picture's pixels: each unpacked, and its colour worked out where a function says it. */
  private picture(dict: Dict, withMasks: boolean): number {
    const { file } = this;
    const pixels =
      Math.max(0, number(file.one(dict.get('Width')))) *
      Math.max(0, number(file.one(dict.get('Height'))));
    const filters = filtersOf(dict, file.one);
    const space = file.one(dict.get('ColorSpace'));
    const colours = isList(space) ? this.colourSpace(space) : { each: 4, steps: 0 };
    const bits = number(file.one(dict.get('BitsPerComponent'))) || 1;
    const bytes = Math.max(1, (bits * colours.each) / 8);
    const slow = filters.some(({ filter }) => SLOW_PICTURES.has(filter)) ? SLOW_PICTURE_BYTE : 1;
    let work = times(pixels, bytes * slow + colours.steps);
    if (withMasks)
      for (const key of ['SMask', 'Mask'])
        for (const mask of file.every(dict.get(key)))
          if (isDict(mask)) work += this.picture(mask, false);
    return work;
  }

  /** How many components a colour has, and the steps of the function that turns it into one the screen knows. */
  private colourSpace(
    space: readonly Value[],
    depth = 0,
  ): { readonly each: number; readonly steps: number } {
    const { file } = this;
    const kind = nameOf(file.one(space[0]));
    if (kind === 'ICCBased' && space[1] instanceof Ref) {
      this.unpackOnce(space[1].object);
      const profile = file.one(space[1]);
      return {
        each: isDict(profile) ? Math.min(32, number(file.one(profile.get('N')))) || 4 : 4,
        steps: 0,
      };
    }
    if (kind === 'Indexed') {
      const base = file.one(space[1]);
      if (depth < 4 && isList(base)) this.colourSpace(base, depth + 1);
      return { each: 1, steps: 0 };
    }
    if (kind !== 'Separation' && kind !== 'DeviceN')
      return { each: kind === 'Lab' || kind === 'CalRGB' ? 3 : 4, steps: 0 };
    const names = file.one(space[1]);
    return {
      each: isList(names) ? Math.max(1, names.length) : 1,
      steps: this.functionSteps(space[3], 0),
    };
  }

  /** The steps of working a function out once. */
  private functionSteps(value: Value | undefined, depth: number): number {
    const { file } = this;
    if (depth > DEEPEST) return ENDLESS;
    const listed = file.one(value);
    if (isList(listed))
      return listed.reduce<number>((sum, one) => sum + this.functionSteps(one, depth + 1), 0);
    if (!isDict(listed)) return 0;
    const object = value instanceof Ref ? value.object : -1;
    const known = object >= 0 ? this.functions.get(object) : undefined;
    if (known !== undefined) return known;
    if (object >= 0) this.functions.set(object, ENDLESS);
    const parts = file.one(listed.get('Functions'));
    let steps = 32;
    if (isList(parts)) for (const part of parts) steps += this.functionSteps(part, depth + 1);
    else if (object >= 0) {
      const bytes = greatest(file.writings(object).map((written) => file.unpacked(written).length));
      if (number(file.one(listed.get('FunctionType'))) === 4) steps = bytes / FUNCTION_BYTES_A_STEP;
    }
    if (object >= 0) this.functions.set(object, steps);
    return steps;
  }

  private shading(value: Value | undefined): Piece | null {
    const key = value instanceof Ref ? `s${value.object}` : null;
    return this.piece(key, () =>
      most(
        this.file.every(value).flatMap((shading) => {
          if (!isDict(shading)) return [];
          const kind = number(this.file.one(shading.get('ShadingType')));
          const space = this.file.one(shading.get('ColorSpace'));
          const colour = isList(space) ? this.colourSpace(space).steps : 0;
          const steps = this.functionSteps(shading.get('Function'), 0) + colour;
          let work = SHADING + steps * (kind === 1 ? PAGE_PIXELS : SHADING_STEPS);
          if (kind >= 4 && value instanceof Ref) {
            const bytes = greatest(
              this.file.writings(value.object).map((one) => this.file.unpacked(one).length),
            );
            work = times(bytes, MESH_BYTE + steps);
          }
          return [{ content: 0, paints: 1, work }];
        }),
      ),
    );
  }

  /** A pattern as the colour of one paint: its cell once, and its tiles over the page. */
  private pattern(value: Value | undefined, around: Dict | null): Piece | null {
    const key = value instanceof Ref ? `p${value.object}/${this.resourcesId(around)}` : null;
    return this.piece(key, (depth) =>
      most(
        this.file.every(value).flatMap((pattern) => {
          if (!isDict(pattern)) return [];
          if (pattern.has('Shading'))
            return [this.costOf(this.shading(pattern.get('Shading')), depth + 1)];
          if (!(value instanceof Ref)) return [];
          const cell = this.costOf(this.form(value, around), depth + 1);
          const matrix = this.file.one(pattern.get('Matrix'));
          const [a, b, c, d] = isList(matrix)
            ? matrix.map((one) => number(this.file.one(one)))
            : [1, 0, 0, 1];
          const grown = Math.abs((a ?? 1) * (d ?? 1) - (b ?? 0) * (c ?? 0));
          const step = Math.abs(
            number(this.file.one(pattern.get('XStep'))) *
              number(this.file.one(pattern.get('YStep'))),
          );
          // A step of nothing is one of the cell's own size to the engine, or none at all.
          const area = step * grown;
          const tiles = area > 0 ? PAGE_POINTS / area : 1;
          return [{ content: cell.content, paints: 1, work: cell.work + tiles * PATTERN_TILE }];
        }),
      ),
    );
  }

  /** A Type 3 font: the heaviest of its glyphs, which any character may be. */
  private glyphs(font: Value | undefined, around: Dict | null): Piece | null {
    const key = font instanceof Ref ? `g${font.object}` : null;
    return this.piece(key, (depth) =>
      most(
        this.file.every(font).flatMap((written) => {
          if (!isDict(written)) return [];
          this.fontStreams(written);
          if (nameOf(this.file.one(written.get('Subtype'))) !== 'Type3') return [];
          const resources = this.file.one(written.get('Resources'));
          const glyphs = this.file.one(written.get('CharProcs'));
          if (!isDict(glyphs)) return [];
          return [
            ...new Set(
              [...glyphs.values()].map((glyph) => (glyph instanceof Ref ? glyph.object : -1)),
            ),
          ]
            .filter((object) => object >= 0)
            .map((object) =>
              this.costOf(
                this.form(new Ref(object), isDict(resources) ? resources : around),
                depth + 1,
              ),
            );
        }),
      ),
    );
  }

  /** What a font brings: its file and its maps, each unpacked whole by the engine. */
  private fontStreams(font: Dict): void {
    const { file } = this;
    const descend = file.one(font.get('DescendantFonts'));
    const kids = isList(descend) ? descend.map((one) => file.one(one)) : [];
    for (const one of [font, ...kids]) {
      if (!isDict(one)) continue;
      const described = file.one(one.get('FontDescriptor'));
      for (const holder of [one, described]) {
        if (!isDict(holder)) continue;
        for (const key of [
          'ToUnicode',
          'Encoding',
          'CIDToGIDMap',
          'FontFile',
          'FontFile2',
          'FontFile3',
        ]) {
          const stream = holder.get(key);
          if (stream instanceof Ref) this.unpackOnce(stream.object);
        }
      }
    }
  }

  private unpackOnce(object: number): void {
    if (this.unpackedOnce.has(object)) return;
    this.unpackedOnce.add(object);
    for (const written of this.file.writings(object))
      if (written.packed) this.file.unpacked(written);
  }

  /** What `runs` draw with `resources`, all that they name with them. */
  private drawn(runs: Iterable<Uint8Array>, resources: Dict | null, depth: number): Cost {
    const { file } = this;
    const listed = new Map<string, Dict | null>();
    const named = (kind: string, name: string): Value | undefined => {
      if (!listed.has(kind)) {
        const list = file.one(resources?.get(kind));
        listed.set(kind, isDict(list) ? list : null);
      }
      return listed.get(kind)?.get(name);
    };
    const remembered = <T>(read: (name: string) => T) => {
      const known = new Map<string, T>();
      return (name: string): T => {
        if (known.has(name)) return known.get(name)!;
        const value = read(name);
        known.set(name, value);
        return value;
      };
    };
    let inline = 0;
    const names: ContentNames<Piece> = {
      drawn: remembered((name) => this.xObject(named('XObject', name), resources)),
      glyphs: remembered((name) => this.glyphs(named('Font', name), resources)),
      pattern: remembered((name) => {
        const pattern = named('Pattern', name);
        return pattern === undefined ? null : this.pattern(pattern, resources);
      }),
      shading: remembered((name) => {
        const shading = named('Shading', name);
        return shading === undefined ? null : this.shading(shading);
      }),
      mask: remembered((name) => {
        const state = file.one(named('ExtGState', name));
        if (!isDict(state) || !state.has('SMask')) return undefined;
        const mask = file.one(state.get('SMask'));
        const group = isDict(mask) ? mask.get('G') : undefined;
        return group instanceof Ref ? this.form(group, resources) : null;
      }),
      inline: (picture) => {
        inline += this.picture(picture, false);
      },
    };
    const own = drawingOf(runs, names);
    let content = own.bytes;
    let paints = own.paints;
    let work = own.bytes * BYTE + own.paints * PAINT + inline;
    for (const [form, drawn] of own.drawn) {
      const cost = this.costOf(form, depth + 1);
      content += times(drawn, cost.content);
      paints += times(drawn, cost.paints);
      work += times(drawn, cost.work);
    }
    for (const [font, characters] of own.glyphs) {
      const cost = this.costOf(font, depth + 1);
      content += cost.content;
      work += times(characters, cost.work);
    }
    for (const uses of [own.patterns, own.shadings])
      for (const [use, painted] of uses) work += times(painted, this.costOf(use, depth + 1).work);
    for (const [mask, under] of own.masked) {
      let painted = under.paints;
      for (const [form, drawn] of under.drawn)
        painted += times(drawn, this.costOf(form, depth + 1).paints);
      work += times(painted, this.costOf(mask, depth + 1).work + PAGE_PIXELS);
    }
    this.budget.hold('page-content', content);
    return { content, paints, work };
  }
}

const ENCRYPT = [...'/Encrypt'].map((letter) => letter.charCodeAt(0));

/** Whether a trailer names an encryption: one is no object, so its words are looked for. */
function holdsEncrypt(bytes: Uint8Array): boolean {
  for (let at = bytes.indexOf(0x45); at >= 0; at = bytes.indexOf(0x45, at + 1))
    if (at > 0 && ENCRYPT.every((letter, index) => bytes[at - 1 + index] === letter)) return true;
  return false;
}

/** What `bytes` ask for, or the first ceiling they pass. */
export function pdfAsks(bytes: Uint8Array, ceilings: PdfAskCeilings): PdfAsksRead {
  try {
    return { ok: true, asks: new Counting(bytes, ceilings).whole() };
  } catch (error) {
    if (error instanceof AsksTooMuch) return { ok: false, what: error.what, found: error.found };
    throw error;
  }
}
