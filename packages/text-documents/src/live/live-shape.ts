// What the live writing may hold (docs/specs/034-text-documents/live-editing-and-storage.md "The layout"), as a closed
// list: every element with what stands in it and its attributes, every mark, each value with its shape. The model's
// types make the list: a field added to them has no shape until it is given one here. What a Participant's update
// brings and is not on it asks for Editing (review.md "How a suggestion is kept").
import * as Y from 'yjs';
import type { KeptXml } from '@livedoc/office-packages';
import { Equations } from '../model/equations';
import type { ContentsLook } from '../model/contents';
import type { HeaderFooterSetOf } from '../model/headers';
import { FIELD_KINDS } from '../model/blocks';
import type { ListPlace } from '../model/lists';
import type { PictureCrop } from '../model/pictures';
import type { PictureMargin, PicturePlacement } from '../model/picture-placement';
import type {
  BorderLine,
  KeptProperties,
  LineHeight,
  ParagraphBorders,
  ParagraphProps,
  TextProps,
} from '../model/props';
import type { Columns, LineNumbers, Margins, PageSetup } from '../model/sections';
import type { CellBorders, CellPadding, CellProps } from '../model/tables';
import type { TabStop } from '../model/tab-stops';
import {
  BODY_BLOCKS,
  BOOKMARK,
  CELL_MERGE,
  CELL_SPLIT,
  CONTENTS,
  DELETION_MARK,
  EQUATION,
  FIELD,
  FOOTNOTE,
  FORMAT_CHANGE_MARK,
  INSERTION_MARK,
  KEPT_BLOCK,
  KEPT_INLINE,
  LINK_MARK,
  PARAGRAPH,
  PARAGRAPH_FORMAT_CHANGE,
  PICTURE,
  RUN_KEPT_MARK,
  SECTION_BREAK,
  TABLE,
  TABLE_CELL,
  TABLE_HEADER,
  TABLE_ROW,
  TEXT_PROPERTY_MARK_OF,
  TEXT_STYLE_MARK,
  type BOOKMARK_ATTRIBUTES,
  type CONTENTS_ATTRIBUTES,
  type EQUATION_ATTRIBUTES,
  type FIELD_ATTRIBUTES,
  type FOOTNOTE_ATTRIBUTES,
  type KEPT_BLOCK_ATTRIBUTES,
  type KEPT_INLINE_ATTRIBUTES,
  type PARAGRAPH_ATTRIBUTES,
  type PICTURE_ATTRIBUTES,
  type SECTION_BREAK_ATTRIBUTES,
  type TABLE_ATTRIBUTES,
  type TABLE_CELL_ATTRIBUTES,
  type TABLE_ROW_ATTRIBUTES,
} from './live-names';
import {
  isWellFormedCellMerge,
  isWellFormedCellSplit,
  type CellMergeMark,
  type CellSplitMark,
} from './live-cell-reshapes';
import type { LiveHeaders, LiveStory } from './live-stories';
import { canonical, deltaOf, isObject, type SuggestionMark } from './live-suggestion-marks';
import type { TextDocumentCommentAuthor } from './live-threads';

type Shape = (value: unknown) => boolean;
type Optional = { readonly optional: Shape };
type Fields<T> = {
  readonly [K in keyof T]-?: Record<never, never> extends Pick<T, K> ? Optional : Shape;
};

const text: Shape = (value) => typeof value === 'string';
const number: Shape = (value) => typeof value === 'number' && Number.isFinite(value);
const flag: Shape = (value) => typeof value === 'boolean';
const never: Shape = () => false;
const oneOf =
  (...values: readonly unknown[]): Shape =>
  (value) =>
    values.includes(value);
const listOf =
  (item: Shape): Shape =>
  (value) =>
    Array.isArray(value) && value.every(item);
const either =
  (...shapes: readonly Shape[]): Shape =>
  (value) =>
    shapes.some((shape) => shape(value));
const optional = (shape: Shape): Optional => ({ optional: shape });

/** An object with the fields of `T` alone, each in its shape; one that may be left out may be there undefined. */
const object = <T extends object>(fields: Fields<T>): Shape => {
  const of = new Map<string, Shape | Optional>(Object.entries(fields));
  const needed = [...of].filter(([, shape]) => typeof shape === 'function').map(([name]) => name);
  return (value) =>
    isObject(value) &&
    needed.every((name) => value[name] !== undefined) &&
    Object.entries(value).every(([name, held]) => {
      const shape = of.get(name);
      if (shape === undefined) return false;
      return typeof shape === 'function' ? shape(held) : held === undefined || shape.optional(held);
    });
};

const xml = object<KeptXml>({
  xml: text,
  ns: (value) => isObject(value) && Object.values(value).every(text),
});
const kept = object<KeptProperties>({
  xml,
  read: text,
  residue: listOf(xml),
  name: optional(text),
  layout: optional(text),
});
const line = object<BorderLine>({
  width: number,
  dash: oneOf('solid', 'dotted', 'dashed'),
  color: text,
  space: number,
});

/** Each text property as a run holds it. */
const TEXT_PROPS: Fields<TextProps> = {
  font: optional(text),
  size: optional(number),
  bold: optional(flag),
  italic: optional(flag),
  underline: optional(flag),
  strike: optional(flag),
  vertical: optional(oneOf('super', 'sub', 'baseline')),
  color: optional(text),
  highlight: optional(text),
  smallCaps: optional(flag),
  transform: optional(oneOf('uppercase', 'lowercase', 'capitalize', 'none')),
};
const textProps = object<TextProps>(TEXT_PROPS);

const lineHeight = either(
  object<Extract<LineHeight, { rule: 'multiple' }>>({ rule: oneOf('multiple'), value: number }),
  object<Exclude<LineHeight, { rule: 'multiple' }>>({
    rule: oneOf('exact', 'atLeast'),
    pt: number,
  }),
);
const paragraphProps = object<ParagraphProps>({
  align: optional(oneOf('start', 'center', 'end', 'justify')),
  indentStart: optional(number),
  indentEnd: optional(number),
  indentFirst: optional(number),
  spaceBefore: optional(number),
  spaceAfter: optional(number),
  lineHeight: optional(lineHeight),
  keepWithNext: optional(flag),
  keepTogether: optional(flag),
  widowControl: optional(flag),
  pageBreakBefore: optional(flag),
  columnBreakBefore: optional(flag),
  outlineLevel: optional(number),
  borders: optional(
    object<ParagraphBorders>({
      top: optional(line),
      bottom: optional(line),
      left: optional(line),
      right: optional(line),
      between: optional(line),
    }),
  ),
  shading: optional(text),
  tabStops: optional(
    listOf(
      object<TabStop>({
        position: number,
        align: oneOf('start', 'center', 'end', 'decimal'),
        leader: optional(oneOf('dot', 'hyphen', 'underscore', 'middle-dot')),
        char: optional(text),
      }),
    ),
  ),
  tabInterval: optional(number),
});
const listPlace = object<ListPlace>({
  id: text,
  level: number,
  checked: optional(flag),
  restart: optional(number),
  unnumbered: optional(flag),
});

const pageSetup = object<PageSetup>({
  width: number,
  height: number,
  orientation: oneOf('portrait', 'landscape'),
  margins: object<Margins>({
    top: number,
    bottom: number,
    left: number,
    right: number,
    header: optional(number),
    footer: optional(number),
  }),
  pageColor: optional(text),
  columns: optional(
    object<Columns>({ count: number, gap: number, separator: optional(oneOf(true)) }),
  ),
});
const story = object<LiveStory>({ story: text, part: optional(text) });
const storySlots = object<HeaderFooterSetOf<LiveStory>>({
  default: optional(story),
  first: optional(story),
  even: optional(story),
});
const headers = object<LiveHeaders>({
  header: optional(storySlots),
  footer: optional(storySlots),
  differentFirst: optional(oneOf(true)),
  differentOddEven: optional(oneOf(true)),
});

/** Each text property's mark (`{ value }`), a link, a text style and a run's kept formatting. */
const RUN_MARK_SHAPES: ReadonlyMap<string, Shape> = new Map([
  ...(Object.entries(TEXT_PROPERTY_MARK_OF) as [keyof TextProps, string][]).map(
    ([property, mark]): [string, Shape] => [
      mark,
      object<{ value: unknown }>({ value: TEXT_PROPS[property].optional }),
    ],
  ),
  [LINK_MARK, object<{ href: string }>({ href: text })],
  [TEXT_STYLE_MARK, object<{ id: string }>({ id: text })],
  [RUN_KEPT_MARK, object<{ kept: KeptProperties }>({ kept })],
]);

const author = object<TextDocumentCommentAuthor>({
  key: optional(text),
  name: text,
  colour: text,
  initials: optional(text),
  fromFile: optional(oneOf(true)),
  fromComparison: optional(oneOf(true)),
});
const mark = object<SuggestionMark>({ id: text, at: number, author });

/** A mark that names what stood before it: only what Reject puts back, each as it was or none, and all of `every`. */
const markBefore =
  (shapeOf: (name: string) => Shape | undefined, every: readonly string[] = []): Shape =>
  (value) => {
    if (!isObject(value) || !isObject(value.before)) return false;
    const { before, ...rest } = value;
    return (
      mark(rest) &&
      every.every((name) => name in (before as object)) &&
      Object.entries(before as object).every(
        ([name, held]) =>
          shapeOf(name) !== undefined &&
          (held === null || held === undefined || shapeOf(name)!(held)),
      )
    );
  };

const PARAGRAPH_FORMAT = { style: text, props: paragraphProps, list: listPlace } as const;
const PARAGRAPH_SHAPES: Record<(typeof PARAGRAPH_ATTRIBUTES)[number], Shape> = {
  ...PARAGRAPH_FORMAT,
  text: textProps,
  kept,
  insertion: mark,
  deletion: mark,
  [PARAGRAPH_FORMAT_CHANGE]: markBefore(
    (name) => PARAGRAPH_FORMAT[name as keyof typeof PARAGRAPH_FORMAT],
    Object.keys(PARAGRAPH_FORMAT),
  ),
};

const cellSides = <T extends object>(side: Shape) =>
  object<{ top?: T; bottom?: T; left?: T; right?: T }>({
    top: optional(side),
    bottom: optional(side),
    left: optional(side),
    right: optional(side),
  });
const CELL_OWN_SHAPES = {
  colspan: number,
  rowspan: number,
  colwidth: listOf(number),
  props: object<CellProps>({
    background: optional(text),
    borders: optional(cellSides<CellBorders>(line)),
    padding: optional(cellSides<CellPadding>(number)),
    verticalAlign: optional(oneOf('top', 'middle', 'bottom')),
  }),
  kept,
  tag: xml,
};
/** Attributes named in `shapes`, each in its shape or none. */
const attributesIn =
  (shapes: Readonly<Record<string, Shape>>): Shape =>
  (value) =>
    isObject(value) &&
    Object.entries(value).every(
      ([name, held]) => held === null || held === undefined || shapes[name]?.(held) === true,
    );
const ownCell = attributesIn(CELL_OWN_SHAPES);
const CELL_SHAPES: Record<(typeof TABLE_CELL_ATTRIBUTES)[number], Shape> = {
  ...CELL_OWN_SHAPES,
  insertion: mark,
  deletion: mark,
  [CELL_MERGE]: (value) =>
    isWellFormedCellMerge(value) &&
    (value as CellMergeMark).before.cells.every(
      (cell) =>
        ownCell(cell.attributes) &&
        (cell.writing === undefined ||
          elementFaults(cell.writing.element, cell.writing.attributes).length === 0),
    ),
  [CELL_SPLIT]: (value) =>
    isWellFormedCellSplit(value) && ownCell((value as CellSplitMark).before.attributes),
};

/** What every object in a line holds beside its own. */
const INLINE_SHAPES = {
  props: textProps,
  style: text,
  link: text,
  kept,
  insertion: mark,
  deletion: mark,
};

const PICTURE_SHAPES: Record<(typeof PICTURE_ATTRIBUTES)[number], Shape> = {
  ...INLINE_SHAPES,
  media: text,
  width: number,
  height: number,
  alt: text,
  title: text,
  decorative: flag,
  crop: object<PictureCrop>({ top: number, right: number, bottom: number, left: number }),
  rotation: number,
  recolour: either(
    object<{ kind: string }>({ kind: oneOf('greyscale') }),
    object<{ kind: string; dark: string; light: string }>({
      kind: oneOf('duotone'),
      dark: text,
      light: text,
    }),
  ),
  transparency: number,
  brightness: number,
  contrast: number,
  placement: object<PicturePlacement>({
    wrap: oneOf('wrap', 'break', 'front', 'behind'),
    margin: object<PictureMargin>({ top: number, right: number, bottom: number, left: number }),
    moves: oneOf('with-text', 'page'),
    x: number,
    y: number,
  }),
  drawing: text,
};

type Element = {
  /** What stands in it, one at least where `some`; nothing where left out. */
  readonly holds?: { readonly of: readonly string[]; readonly some?: true };
  readonly attributes: Readonly<Record<string, Shape>>;
  /** The attributes it cannot be read without. */
  readonly needs?: readonly string[];
};

/** A run of text among an element's children. */
const TEXT = '#text';
const INLINE = [PICTURE, EQUATION, BOOKMARK, KEPT_INLINE, FIELD, FOOTNOTE] as const;

const ELEMENTS: Readonly<Record<string, Element>> = {
  [PARAGRAPH]: { holds: { of: [TEXT, ...INLINE] }, attributes: PARAGRAPH_SHAPES },
  [SECTION_BREAK]: {
    attributes: {
      start: oneOf('next-page', 'continuous', 'even-page', 'odd-page'),
      setup: pageSetup,
      headers,
      numberStart: number,
      lineNumbers: object<LineNumbers>({
        restart: oneOf('continuous', 'page', 'section'),
        countBy: optional(number),
      }),
      kept,
      region: xml,
      insertion: mark,
      deletion: mark,
    } satisfies Record<(typeof SECTION_BREAK_ATTRIBUTES)[number], Shape>,
    needs: ['start', 'setup'],
  },
  // `table` holds a table whole, as documents imported before the editor drew tables hold one: nothing writes it.
  [KEPT_BLOCK]: {
    attributes: { name: text, xml, table: never } satisfies Record<
      (typeof KEPT_BLOCK_ATTRIBUTES)[number],
      Shape
    >,
    needs: ['name', 'xml'],
  },
  [CONTENTS]: {
    holds: { of: [PARAGRAPH], some: true },
    attributes: {
      look: oneOf('plain', 'dotted', 'links' satisfies ContentsLook),
      levels: number,
      insertion: mark,
      deletion: mark,
    } satisfies Record<(typeof CONTENTS_ATTRIBUTES)[number], Shape>,
  },
  [TABLE]: {
    holds: { of: [TABLE_ROW], some: true },
    attributes: {
      align: oneOf('center', 'end'),
      indent: number,
      kept,
      tag: xml,
      insertion: mark,
      deletion: mark,
    } satisfies Record<(typeof TABLE_ATTRIBUTES)[number], Shape>,
  },
  [TABLE_ROW]: {
    holds: { of: [TABLE_CELL, TABLE_HEADER] },
    attributes: {
      height: number,
      heightRule: oneOf('exact'),
      breaks: flag,
      kept,
      tag: xml,
      insertion: mark,
      deletion: mark,
    } satisfies Record<(typeof TABLE_ROW_ATTRIBUTES)[number], Shape>,
  },
  [TABLE_CELL]: { holds: { of: BODY_BLOCKS, some: true }, attributes: CELL_SHAPES },
  [TABLE_HEADER]: { holds: { of: BODY_BLOCKS, some: true }, attributes: CELL_SHAPES },
  [PICTURE]: { attributes: PICTURE_SHAPES, needs: ['media', 'width', 'height'] },
  [EQUATION]: {
    attributes: {
      ...INLINE_SHAPES,
      math: (value) => Equations.of(value) !== undefined,
    } satisfies Record<(typeof EQUATION_ATTRIBUTES)[number], Shape>,
    needs: ['math'],
  },
  [BOOKMARK]: {
    attributes: { ...INLINE_SHAPES, name: text } satisfies Record<
      (typeof BOOKMARK_ATTRIBUTES)[number],
      Shape
    >,
    needs: ['name'],
  },
  [KEPT_INLINE]: {
    attributes: { ...INLINE_SHAPES, name: text, xml } satisfies Record<
      (typeof KEPT_INLINE_ATTRIBUTES)[number],
      Shape
    >,
    needs: ['name', 'xml'],
  },
  [FIELD]: {
    attributes: { ...INLINE_SHAPES, field: oneOf(...FIELD_KINDS), text } satisfies Record<
      (typeof FIELD_ATTRIBUTES)[number],
      Shape
    >,
    needs: ['field'],
  },
  [FOOTNOTE]: {
    attributes: { ...INLINE_SHAPES, story: text } satisfies Record<
      (typeof FOOTNOTE_ATTRIBUTES)[number],
      Shape
    >,
    needs: ['story'],
  },
};

const TEXT_MARKS: ReadonlyMap<string, Shape> = new Map([
  ...RUN_MARK_SHAPES,
  [INSERTION_MARK, mark],
  [DELETION_MARK, mark],
  [FORMAT_CHANGE_MARK, markBefore((name) => RUN_MARK_SHAPES.get(name))],
]);

const shown = (value: unknown): string => JSON.stringify(canonical(value)) ?? 'undefined';

/** What is not on the list of an element's name and attributes. */
function elementFaults(name: string, attributes: Readonly<Record<string, unknown>>): string[] {
  const element = ELEMENTS[name];
  if (element === undefined) return [`${name}: no such element`];
  return [
    ...(element.needs ?? [])
      .filter((needed) => attributes[needed] === undefined)
      .map((needed) => `${name}.${needed}: missing`),
    ...Object.entries(attributes)
      .filter(([attribute, value]) => element.attributes[attribute]?.(value) !== true)
      .map(([attribute, value]) => `${name}.${attribute}: ${shown(value)}`),
  ];
}

function textFaults(node: Y.XmlText): string[] {
  const own = Object.keys(node.getAttributes()).map((name) => `${TEXT}.${name}: no such attribute`);
  return deltaOf(node).reduce((faults, op) => {
    if (typeof op.insert !== 'string') faults.push(`${TEXT}: ${shown(op.insert)}`);
    for (const [name, value] of Object.entries(op.attributes ?? {}))
      if (TEXT_MARKS.get(name)?.(value) !== true) faults.push(`${name}: ${shown(value)}`);
    return faults;
  }, own);
}

function childFaults(parent: Y.XmlFragment | Y.XmlElement, name: string, holds: Element['holds']) {
  const faults: string[] = [];
  const children = parent.toArray() as unknown[];
  if (holds?.some && children.length === 0) faults.push(`${name}: empty`);
  for (const child of children) {
    const childName =
      child instanceof Y.XmlText
        ? TEXT
        : child instanceof Y.XmlElement
          ? child.nodeName
          : '#unreadable';
    if (!holds?.of.includes(childName)) faults.push(`${childName} in ${name}`);
    if (child instanceof Y.XmlText) faults.push(...textFaults(child));
    else if (child instanceof Y.XmlElement)
      faults.push(
        ...elementFaults(childName, child.getAttributes()),
        ...childFaults(child, childName, ELEMENTS[childName]?.holds),
      );
  }
  return faults;
}

export const LiveShape = {
  /** The elements of the writing: what each holds and its attributes' names. */
  elements: ELEMENTS as Readonly<Record<string, { holds?: Element['holds']; attributes: object }>>,
  /** What stands in a body, a header, a footer or a note. */
  blocks: BODY_BLOCKS as readonly string[],
  /** A run of text among an element's children. */
  text: TEXT,
  /** The marks a run of text carries. */
  marks: [...TEXT_MARKS.keys()] as readonly string[],
  /** What a body, a header, a footer or a note holds that is not on the list, each said with its value. */
  faults: (fragment: Y.XmlFragment): readonly string[] =>
    childFaults(fragment, '#root', { of: BODY_BLOCKS }),
} as const;
