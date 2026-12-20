// A built field's Options tab (docs/specs/035-pdf-documents/building-fields.md "Properties": Options;
// live-editing-and-storage.md "The layout"): by type, a text field's alignment, default value, multi-line, scrolling,
// character limit, password and comb; a date field's alignment and default value. Its entry holds each only where it
// is not a new field's; options that do not go together are read as the panel shows them, never as malformed. Pure.
import type { BuiltFieldType } from './built-field';
import { PDF_FIELD_VALUE_MAX_CHARS } from './limits';

/** Where a field's words stand in its box (ISO 32000-2, 12.7.4.3 `Q`). */
export const BUILT_FIELD_ALIGNMENTS = ['left', 'centre', 'right'] as const;
export type BuiltFieldAlignment = (typeof BUILT_FIELD_ALIGNMENTS)[number];

/** A built field's Options, each read whole; `limit` 0 where there is none. */
export type BuiltFieldOptionProperties = {
  readonly alignment: BuiltFieldAlignment;
  readonly defaultValue: string;
  readonly multiLine: boolean;
  readonly scrolls: boolean;
  readonly limit: number;
  readonly password: boolean;
  readonly comb: boolean;
};

/** (default) A new field's Options: left, no default value, one line, scrolling, no limit, no password, no comb. */
export const BUILT_FIELD_OPTION_DEFAULTS: BuiltFieldOptionProperties = {
  alignment: 'left',
  defaultValue: '',
  multiLine: false,
  scrolls: true,
  limit: 0,
  password: false,
  comb: false,
};

/** A built field's Options as its entry holds them: each absent where it is a new field's. */
export type HeldOptionProperties = Partial<BuiltFieldOptionProperties>;

export const BUILT_FIELD_OPTION_KEYS = Object.keys(
  BUILT_FIELD_OPTION_DEFAULTS,
) as readonly (keyof BuiltFieldOptionProperties)[];

/** The Options each type holds (building-fields.md "Properties": Options). */
const KEYS_BY_TYPE: Readonly<
  Record<BuiltFieldType, readonly (keyof BuiltFieldOptionProperties)[]>
> = {
  text: BUILT_FIELD_OPTION_KEYS,
  date: ['alignment', 'defaultValue'],
  'tick-box': [],
  radio: [],
  dropdown: [],
  list: [],
  picture: [],
  button: [],
  signature: [],
};

/** The Options a type holds. */
export const optionKeysOf = (type: BuiltFieldType): readonly (keyof BuiltFieldOptionProperties)[] =>
  KEYS_BY_TYPE[type];

const isLimit = (value: unknown): boolean =>
  Number.isSafeInteger(value) &&
  (value as number) >= 1 &&
  (value as number) <= PDF_FIELD_VALUE_MAX_CHARS;

/** Whether each Options key an entry holds is one it may hold, never the new field's own value. */
const VALID: Readonly<Record<keyof BuiltFieldOptionProperties, (value: unknown) => boolean>> = {
  alignment: (value) => value === 'centre' || value === 'right',
  defaultValue: (value) =>
    typeof value === 'string' && value.length > 0 && value.length <= PDF_FIELD_VALUE_MAX_CHARS,
  multiLine: (value) => value === true,
  scrolls: (value) => value === false,
  limit: isLimit,
  password: (value) => value === true,
  comb: (value) => value === true,
};

export const BuiltFieldOptions = {
  /** The Options an entry of `type` holds; null where a key is malformed or holds a new field's own value. */
  held: (
    type: BuiltFieldType,
    value: Readonly<Record<string, unknown>>,
  ): HeldOptionProperties | null => {
    const held: Record<string, unknown> = {};
    for (const key of optionKeysOf(type)) {
      const one = value[key];
      if (one === undefined) continue;
      if (!VALID[key](one)) return null;
      held[key] = one;
    }
    return held;
  },
  /**
   * A field's Options read whole, as the panel shows them: Comb only with a limit and with neither Multi-line nor
   * Password; no default value for a password field; a default value one line unless multi-line, and no longer than
   * the limit.
   */
  of: (held: HeldOptionProperties): BuiltFieldOptionProperties => {
    const whole = Object.fromEntries(
      BUILT_FIELD_OPTION_KEYS.map((key) => [key, held[key] ?? BUILT_FIELD_OPTION_DEFAULTS[key]]),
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
