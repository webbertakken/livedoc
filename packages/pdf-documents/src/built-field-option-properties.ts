// A built field's Options tab (docs/specs/035-pdf-documents/building-fields.md "Properties": Options;
// live-editing-and-storage.md "The layout"): by type, a text field's alignment, default value, multi-line, scrolling,
// character limit, password and comb; a date field's alignment and default value; a tick box's and a radio button's
// glyph and whether it is on by default; a dropdown's and a list's sorting, default option, and typing or several
// allowed; a button's label. Its entry holds each only where it is not a new field's of its type; options
// that do not go together are read as the panel shows them, never as malformed. Pure.
import type { BuiltFieldType } from './built-field';
import { PDF_FIELD_NAME_MAX_CHARS, PDF_FIELD_VALUE_MAX_CHARS } from './limits';

/** Where a field's words stand in its box (ISO 32000-2, 12.7.4.3 `Q`). */
export const BUILT_FIELD_ALIGNMENTS = ['left', 'centre', 'right'] as const;
export type BuiltFieldAlignment = (typeof BUILT_FIELD_ALIGNMENTS)[number];

/** The mark a tick box or a radio button shows when on. */
export const BUILT_FIELD_GLYPHS = ['tick', 'cross', 'circle', 'square', 'diamond', 'star'] as const;
export type BuiltFieldGlyph = (typeof BUILT_FIELD_GLYPHS)[number];

/** Each glyph's ZapfDingbats character, as Acrobat writes it in `MK` `CA`. */
export const BUILT_FIELD_GLYPH_CHARACTERS: Readonly<Record<BuiltFieldGlyph, string>> = {
  tick: '4',
  cross: '8',
  circle: 'l',
  square: 'n',
  diamond: 'u',
  star: 'H',
};

/** A built field's Options, each read whole; `limit` 0 where there is none. */
export type BuiltFieldOptionProperties = {
  readonly alignment: BuiltFieldAlignment;
  readonly defaultValue: string;
  readonly multiLine: boolean;
  readonly scrolls: boolean;
  readonly limit: number;
  readonly password: boolean;
  readonly comb: boolean;
  readonly glyph: BuiltFieldGlyph;
  readonly ticked: boolean;
  readonly sorted: boolean;
  // The shown name of a dropdown's or a list's default option; empty for none.
  readonly defaultOption: string;
  readonly typing: boolean;
  readonly several: boolean;
  // A button's words; empty for those of its action.
  readonly label: string;
};

/**
 * (default) A new field's Options: left, no default value, one line, scrolling, no limit, no password, no comb; a
 * tick, off. A radio button's glyph is a circle (optionDefaultsOf).
 */
export const BUILT_FIELD_OPTION_DEFAULTS: BuiltFieldOptionProperties = {
  alignment: 'left',
  defaultValue: '',
  multiLine: false,
  scrolls: true,
  limit: 0,
  password: false,
  comb: false,
  glyph: 'tick',
  ticked: false,
  sorted: false,
  defaultOption: '',
  typing: false,
  several: false,
  label: '',
};

/** (default) A new field's Options by its type: a radio button's glyph a circle, as Acrobat's. */
export const optionDefaultsOf = (type: BuiltFieldType): BuiltFieldOptionProperties =>
  type === 'radio'
    ? { ...BUILT_FIELD_OPTION_DEFAULTS, glyph: 'circle' }
    : BUILT_FIELD_OPTION_DEFAULTS;

/** A built field's Options as its entry holds them: each absent where it is a new field's. */
export type HeldOptionProperties = Partial<BuiltFieldOptionProperties>;

export const BUILT_FIELD_OPTION_KEYS = Object.keys(
  BUILT_FIELD_OPTION_DEFAULTS,
) as readonly (keyof BuiltFieldOptionProperties)[];

/** The Options each type holds (building-fields.md "Properties": Options). */
const KEYS_BY_TYPE: Readonly<
  Record<BuiltFieldType, readonly (keyof BuiltFieldOptionProperties)[]>
> = {
  text: ['alignment', 'defaultValue', 'multiLine', 'scrolls', 'limit', 'password', 'comb'],
  date: ['alignment', 'defaultValue'],
  'tick-box': ['glyph', 'ticked'],
  radio: ['glyph', 'ticked'],
  dropdown: ['sorted', 'defaultOption', 'typing'],
  list: ['sorted', 'defaultOption', 'several'],
  picture: [],
  button: ['label'],
  signature: [],
};

/** The Options a type holds. */
export const optionKeysOf = (type: BuiltFieldType): readonly (keyof BuiltFieldOptionProperties)[] =>
  KEYS_BY_TYPE[type];

const isLimit = (value: unknown): boolean =>
  Number.isSafeInteger(value) &&
  (value as number) >= 1 &&
  (value as number) <= PDF_FIELD_VALUE_MAX_CHARS;

const isFlag = (value: unknown): boolean => typeof value === 'boolean';

/** Whether each Options key an entry holds is one it may hold; a new field's own value is refused apart. */
const VALID: Readonly<Record<keyof BuiltFieldOptionProperties, (value: unknown) => boolean>> = {
  alignment: (value) => (BUILT_FIELD_ALIGNMENTS as readonly unknown[]).includes(value),
  defaultValue: (value) => typeof value === 'string' && value.length <= PDF_FIELD_VALUE_MAX_CHARS,
  multiLine: isFlag,
  scrolls: isFlag,
  limit: isLimit,
  password: isFlag,
  comb: isFlag,
  glyph: (value) => (BUILT_FIELD_GLYPHS as readonly unknown[]).includes(value),
  ticked: isFlag,
  sorted: isFlag,
  defaultOption: (value) => typeof value === 'string' && value.length <= PDF_FIELD_NAME_MAX_CHARS,
  typing: isFlag,
  several: isFlag,
  label: (value) => typeof value === 'string' && value.length <= PDF_FIELD_NAME_MAX_CHARS,
};

export const BuiltFieldOptions = {
  /** Whether a value is one an Options key may hold, a new field's own too. */
  valid: (key: keyof BuiltFieldOptionProperties, value: unknown): boolean =>
    value === BUILT_FIELD_OPTION_DEFAULTS[key] || VALID[key](value),
  /** The Options an entry of `type` holds; null where a key is malformed or holds a new field's own value. */
  held: (
    type: BuiltFieldType,
    value: Readonly<Record<string, unknown>>,
  ): HeldOptionProperties | null => {
    const held: Record<string, unknown> = {};
    const defaults = optionDefaultsOf(type);
    for (const key of optionKeysOf(type)) {
      const one = value[key];
      if (one === undefined) continue;
      if (one === defaults[key] || !VALID[key](one)) return null;
      held[key] = one;
    }
    return held;
  },
  /**
   * A field's Options read whole, as the panel shows them: Comb only with a limit and with neither Multi-line nor
   * Password; no default value for a password field; a default value one line unless multi-line, and no longer than
   * the limit.
   */
  of: (type: BuiltFieldType, held: HeldOptionProperties): BuiltFieldOptionProperties => {
    const defaults = optionDefaultsOf(type);
    const whole = Object.fromEntries(
      BUILT_FIELD_OPTION_KEYS.map((key) => [key, held[key] ?? defaults[key]]),
    ) as BuiltFieldOptionProperties;
    const comb = whole.comb && whole.limit > 0 && !whole.multiLine && !whole.password;
    const oneLine = whole.multiLine
      ? whole.defaultValue
      : whole.defaultValue.replace(/\r\n|\r|\n/g, ' ');
    const defaultValue = whole.password
      ? ''
      : whole.limit > 0
        ? oneLine.slice(0, whole.limit)
        : oneLine;
    return { ...whole, comb, defaultValue };
  },
} as const;
