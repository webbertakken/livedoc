// An element's style fields of the wrong type, dropped where stored elements enter (./stored-elements): from
// storage, a peer, a paste, a file or an agent's write. The renderers look a padding, a corner, a border up by
// name and do arithmetic with a rotation or an opacity, so `padding: 12` drew the label at x = NaN (gone), and
// `opacity: "50%"` or `shadow: true` put NaN into the drawing. Without the field the element draws with its
// default, as one that never set it does.
//
// The validator refuses what this drops (styleTypeIssue), so nothing is saved or relayed that a read would settle.
// Only the TYPE is checked, never the value: a padding or a border this build does not know (a newer build's) is
// still text and passes, so an older browser never drops what a newer one wrote (docs/specs/006-document/
// document-structure.md "Styles have their types").

import type { Element } from './index';
import { isRecord } from './is-record';
import { type ElementValidationIssue, isNum, issue } from './validate-primitives';

const isText = (v: unknown) => typeof v === 'string';
// A text size is a preset's name or a size in px.
const isTextSizeLike = (v: unknown) => isText(v) || isNum(v);
// A shadow is its offsets, blur and strength (./shadow).
const isShadowLike = (v: unknown) =>
  isRecord(v) && isNum(v.offsetX) && isNum(v.offsetY) && isNum(v.blur) && isNum(v.opacity);
// A table's sizes: px for a size that was set, nothing for one that follows its content.
const isSizeList = (v: unknown) =>
  Array.isArray(v) && v.every((size) => (size ?? null) === null || isNum(size));
// Where an arrow's label was dragged to: along the line, and off it.
const isLabelOffset = (v: unknown) => isRecord(v) && isNum(v.t) && isNum(v.offset);

type StyleType = {
  field: string;
  valid: (value: unknown, el: Record<string, unknown>) => boolean;
  rule: (el: Record<string, unknown>) => string;
};

const NAME_RULE = () => 'a name';
const NUMBER_RULE = () => 'a finite number';

// Fields that hold a name.
const NAME_FIELDS = ['padding', 'borderRadius', 'strokeStyle', 'textAlignX', 'textAlignY'];

/** Optional fields that hold one number, on whichever type of element they stand. */
export const NUMBER_FIELDS = [
  'rotation',
  'opacity',
  'fontWeight',
  'letterSpacing',
  'textArc',
  'textScale',
  'penWidth',
  'streamline',
  'labelMaxWidth',
  'progress',
  'rating',
  'railCount',
  'headerSize',
  'stackGap',
  'stackPadding',
  'stackColumns',
  'naturalWidth',
  'naturalHeight',
  'agendaCurrent',
  'agendaTimerStartedAt',
  'quizCorrect',
  'quizSeconds',
  'quizStartedAt',
  'quizLockedAt',
  'qaRev',
] as const;

// Each style field and the type it holds. An arrow's stroke width is px; every other element's is a named border
// weight.
const STYLE_TYPES: readonly StyleType[] = [
  ...NAME_FIELDS.map((field) => ({ field, valid: isText, rule: NAME_RULE })),
  ...NUMBER_FIELDS.map((field) => ({ field, valid: isNum, rule: NUMBER_RULE })),
  { field: 'textSize', valid: isTextSizeLike, rule: () => 'a size name or a finite number of px' },
  {
    field: 'shadow',
    valid: isShadowLike,
    rule: () => 'a shadow: finite offsetX, offsetY, blur and opacity',
  },
  {
    field: 'strokeWidth',
    valid: (v, el) => (el.type === 'arrow' ? isNum(v) : isText(v)),
    rule: (el) => (el.type === 'arrow' ? NUMBER_RULE() : NAME_RULE()),
  },
  { field: 'colWidths', valid: isSizeList, rule: () => 'a list of finite numbers or null' },
  { field: 'rowHeights', valid: isSizeList, rule: () => 'a list of finite numbers or null' },
  { field: 'labelOffset', valid: isLabelOffset, rule: () => 'an offset: a finite t and offset' },
];

/** The first style field of the wrong type an element holds, for the validator (./validate). */
export function styleTypeIssue(el: Record<string, unknown>): ElementValidationIssue | null {
  for (const { field, valid, rule } of STYLE_TYPES)
    if (el[field] !== undefined && !valid(el[field], el)) return issue(field, rule(el));
  return null;
}

/** The elements with every style field of the wrong type taken off; the same array when none had one. */
export function dropMalformedStyles(elements: Element[]): Element[] {
  let out: Element[] | null = null;
  elements.forEach((el, i) => {
    const raw = el as unknown as Record<string, unknown>;
    const bad = STYLE_TYPES.filter(
      ({ field, valid }) => raw[field] !== undefined && !valid(raw[field], raw),
    );
    if (bad.length === 0) return;
    const next = { ...raw };
    for (const { field } of bad) delete next[field];
    out ??= elements.slice();
    out[i] = next as unknown as Element;
  });
  return out ?? elements;
}
