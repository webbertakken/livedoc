// A field built in Editing (docs/specs/035-pdf-documents/building-fields.md "In the file"; live-editing-and-storage.md
// "The layout"): the `fields` root's entry by a fresh id, its type, its full name, its page and its box, and what its
// type holds: a tick box's or a radio button's option, a dropdown's or a list's options, a button's action; and its
// General and Look properties where set (building-fields.md "Properties"). Pure: the surface, the digest and the bake
// each read a built field through here.
import {
  BUILT_FIELD_LOOK,
  BUILT_FIELD_LOOK_KEYS,
  BuiltFieldLooks,
  type BuiltFieldLook,
  type HeldLook,
} from './built-field-look';
import {
  BUILT_FIELD_OPTION_KEYS,
  optionDefaultsOf,
  BuiltFieldOptions,
  optionKeysOf,
  type BuiltFieldOptionProperties,
  type HeldOptionProperties,
} from './built-field-option-properties';
import {
  BUILT_FIELD_DATE_PATTERNS,
  BuiltFieldFormats,
  type BuiltFieldDatePattern,
  type BuiltFieldFormat,
} from './built-field-format';
import {
  BuiltFieldCalculations,
  type BuiltFieldCalculation,
  type BuiltFieldRange,
} from './built-field-calculation';
import { isRecord } from './header-footer';
import {
  PDF_FIELD_NAME_MAX_CHARS,
  PDF_FIELD_OPTIONS_MAX,
  PDF_MAX_COORDINATE,
  PDF_NAME_MAX_CHARS,
} from './limits';
import type { ObjectBounds } from './object-place';
import { PageName } from './page-name';

/** What the field tools make (building-fields.md "The field tools"). */
export const BUILT_FIELD_TYPES = [
  'text',
  'date',
  'tick-box',
  'radio',
  'dropdown',
  'list',
  'picture',
  'button',
  'signature',
] as const;
export type BuiltFieldType = (typeof BUILT_FIELD_TYPES)[number];

/** A button's action: the form's fields emptied, or a page gone to. */
export type BuiltButtonAction = 'reset' | { readonly page: PageName };

/** Whether a field's box shows and prints (building-fields.md "Properties": Visibility). */
export const BUILT_FIELD_VISIBILITIES = ['visible', 'hidden', 'no-print', 'print-only'] as const;
export type BuiltFieldVisibility = (typeof BUILT_FIELD_VISIBILITIES)[number];

/** A built field's General properties as its entry holds them: each absent where it is its default. */
type General = {
  readonly tooltip?: string;
  readonly visibility?: Exclude<BuiltFieldVisibility, 'visible'>;
  readonly readOnly?: true;
  readonly required?: true;
  readonly locked?: true;
};

/** A built field's General properties, each read whole: no tooltip, visible, neither read-only, required nor locked. */
export type BuiltFieldGeneral = {
  readonly tooltip: string;
  readonly visibility: BuiltFieldVisibility;
  readonly readOnly: boolean;
  readonly required: boolean;
  readonly locked: boolean;
};

/**
 * The families a built field changes type within (building-fields.md "Properties": Type); a type of none keeps its
 * own.
 */
const FAMILIES: readonly (readonly BuiltFieldType[])[] = [
  ['text', 'date', 'dropdown', 'list'],
  ['tick-box', 'radio'],
];

/**
 * The properties that are the field's, shared by every box built with its name: its tooltip, read-only, required,
 * look and options; visibility, the lock and whether a tick box or radio button is on by default are each box's.
 */
export const BUILT_FIELD_SHARED = [
  'tooltip',
  'readOnly',
  'required',
  ...BUILT_FIELD_LOOK_KEYS,
  ...BUILT_FIELD_OPTION_KEYS.filter((key) => key !== 'ticked'),
] as const;

/** A built field's properties set in its panel, each read whole: its General, its Look and its Options. */
export type BuiltFieldProperties = BuiltFieldGeneral & BuiltFieldLook & BuiltFieldOptionProperties;

/** A field's properties as a new field of its type has them: each held only where it differs. */
const defaultsOf = (type: BuiltFieldType): BuiltFieldProperties => ({
  tooltip: '',
  visibility: 'visible',
  readOnly: false,
  required: false,
  locked: false,
  ...BUILT_FIELD_LOOK,
  ...optionDefaultsOf(type),
});

type Base<T extends BuiltFieldType> = General &
  HeldLook &
  HeldOptionProperties & {
    readonly type: T;
    readonly name: string;
    readonly page: PageName;
    readonly rect: ObjectBounds;
    readonly added: number;
    // A text field's Format; absent for none.
    readonly format?: BuiltFieldFormat;
    // A date field's pattern; absent for a new one's.
    readonly datePattern?: BuiltFieldDatePattern;
    // A text field's Validate and Calculate; absent for none.
    readonly range?: BuiltFieldRange;
    readonly calculation?: BuiltFieldCalculation;
  };

/** One member a type, so a field narrows by its type. */
type Each<T extends BuiltFieldType, More> = T extends unknown ? Base<T> & More : never;

export type BuiltField =
  | Each<'text' | 'date' | 'picture' | 'signature', unknown>
  | Each<'tick-box' | 'radio', { readonly option: string }>
  | Each<
      'dropdown' | 'list',
      {
        readonly options: readonly string[];
        // Each option's stored value, empty for its shown name; absent where every one is.
        readonly optionValues?: readonly string[];
      }
    >
  | Each<'button', { readonly action: BuiltButtonAction }>;

/** A dropdown's or a list's option: its shown name and its stored value. */
export type BuiltFieldChoice = { readonly text: string; readonly value: string };

/** A built field's id: `n:<id>`. */
export type BuiltFieldId = string;

/** (default) What a tick box stands for when on where it gives nothing else. */
export const BUILT_TICK_BOX_OPTION = 'Yes';

/** (default) What a new radio button stands for, its own group (building-fields.md "The field tools"). */
export const BUILT_RADIO_OPTION = 'Choice 1';

/** (default) A new dropdown's and list's options. */
export const BUILT_FIELD_OPTIONS: readonly string[] = ['Option 1', 'Option 2', 'Option 3'];

/**
 * (default) A field's size placed by a press, in points as the page shows: wide enough for a line of Helvetica 12 in
 * a text field, a tick box a tick's square, a list three lines (building-fields.md "The field tools"). Safe range: from
 * PDF_OBJECT_MIN_SIZE_PT to a page's side.
 */
export const BUILT_FIELD_SIZES_PT: Readonly<
  Record<BuiltFieldType, { readonly width: number; readonly height: number }>
> = {
  text: { width: 144, height: 22 },
  date: { width: 96, height: 22 },
  'tick-box': { width: 14, height: 14 },
  radio: { width: 14, height: 14 },
  dropdown: { width: 144, height: 22 },
  list: { width: 144, height: 66 },
  picture: { width: 96, height: 96 },
  button: { width: 96, height: 24 },
  signature: { width: 180, height: 48 },
};

/** (default) The word a new field of each type is named with, before its number ("Text 3"). */
export const BUILT_FIELD_WORDS: Readonly<Record<BuiltFieldType, string>> = {
  text: 'Text',
  date: 'Date',
  'tick-box': 'Tick box',
  radio: 'Radio',
  dropdown: 'Dropdown',
  list: 'List',
  picture: 'Picture',
  button: 'Button',
  signature: 'Signature',
};

const escaped = (words: string) => words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const ID = /^n:[A-Za-z0-9_-]{1,64}$/;

const isCoordinate = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= PDF_MAX_COORDINATE;

const isText = (value: unknown, most: number): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= most;

/** A full name: 1 to PDF_FIELD_NAME_MAX_CHARS characters, its parts between dots none empty. */
const isName = (value: unknown): value is string =>
  isText(value, PDF_FIELD_NAME_MAX_CHARS) && value.split('.').every((part) => part !== '');

const KEYS: Readonly<Record<BuiltFieldType, readonly string[]>> = {
  text: ['format', 'range', 'calculation'],
  date: ['datePattern'],
  picture: [],
  signature: [],
  'tick-box': ['option'],
  radio: ['option'],
  dropdown: ['options', 'optionValues'],
  list: ['options', 'optionValues'],
  button: ['action'],
};
const BASE_KEYS = [
  'type',
  'name',
  'page',
  'rect',
  'added',
  'tooltip',
  'visibility',
  'readOnly',
  'required',
  'locked',
  ...BUILT_FIELD_LOOK_KEYS,
];

/** The General properties an entry holds, within their limits; null where one is malformed. */
function generalOf(value: Readonly<Record<string, unknown>>): General | null {
  const { tooltip, visibility, readOnly, required, locked } = value;
  if (tooltip !== undefined && !isText(tooltip, PDF_NAME_MAX_CHARS)) return null;
  if (
    visibility !== undefined &&
    (visibility === 'visible' ||
      !(BUILT_FIELD_VISIBILITIES as readonly unknown[]).includes(visibility))
  )
    return null;
  if (readOnly !== undefined && readOnly !== true) return null;
  if (required !== undefined && required !== true) return null;
  if (locked !== undefined && locked !== true) return null;
  return {
    ...(tooltip === undefined ? {} : { tooltip }),
    ...(visibility === undefined
      ? {}
      : { visibility: visibility as Exclude<BuiltFieldVisibility, 'visible'> }),
    ...(readOnly ? { readOnly } : {}),
    ...(required ? { required } : {}),
    ...(locked ? { locked } : {}),
  };
}

/** Whether a field of `type` holds `value` once changed from `field` (building-fields.md "Properties": Type). */
function holds(
  field: BuiltField,
  type: BuiltFieldType,
  value: string | readonly string[],
): boolean {
  if (typeof value !== 'string') return type === 'list' && field.type === 'list';
  if (type === 'text' || type === 'date' || type === 'tick-box' || type === 'radio') return true;
  return 'options' in field && field.options.includes(value);
}

/** A field's keys but those holding a new field's own value of `type`, as a field changed to it holds them. */
const withoutDefaultsOf = (field: BuiltField, type: BuiltFieldType) => {
  const defaults = defaultsOf(type);
  return Object.fromEntries(
    Object.entries(field).filter(
      ([key, value]) => !(key in defaults) || defaults[key as keyof BuiltFieldProperties] !== value,
    ),
  );
};

/** A field's General, Look and the Options its type holds as its entry holds them; null where one is malformed. */
const heldOf = (
  value: Readonly<Record<string, unknown>>,
  type: BuiltFieldType,
): (General & HeldLook & HeldOptionProperties) | null => {
  const general = generalOf(value);
  const look = BuiltFieldLooks.held(value);
  const options = BuiltFieldOptions.held(type, value);
  return general && look && options ? { ...general, ...look, ...options } : null;
};

function actionOf(value: unknown): BuiltButtonAction | null {
  if (value === 'reset') return 'reset';
  if (!isRecord(value) || Object.keys(value).length !== 1) return null;
  const page = PageName.parse(value.page);
  return page ? { page } : null;
}

export const BuiltFields = {
  /** A fresh id for a field built now. */
  fresh: (): BuiltFieldId => `n:${crypto.randomUUID()}`,
  /**
   * A new field's name: its type's word and one past the highest number any name of `taken` holds after that word,
   * from 1 (building-fields.md "The field tools").
   */
  nameFor: (type: BuiltFieldType, taken: Iterable<string>): string => {
    const word = BUILT_FIELD_WORDS[type];
    const numbered = new RegExp(`^${escaped(word)} (\\d{1,9})$`);
    let highest = 0;
    for (const name of taken) {
      const found = numbered.exec(name);
      if (found) highest = Math.max(highest, Number(found[1]));
    }
    return `${word} ${highest + 1}`;
  },
  /** A new field of `type`, named, on its page in its box, with what its type holds by default. */
  made: (
    type: BuiltFieldType,
    name: string,
    page: PageName,
    rect: ObjectBounds,
    added: number,
  ): BuiltField => {
    const base = { name, page, rect, added };
    switch (type) {
      case 'tick-box':
        return { type, ...base, option: BUILT_TICK_BOX_OPTION };
      case 'radio':
        return { type, ...base, option: BUILT_RADIO_OPTION };
      case 'dropdown':
      case 'list':
        return { type, ...base, options: BUILT_FIELD_OPTIONS };
      case 'button':
        return { type, ...base, action: 'reset' };
      default:
        return { type, ...base };
    }
  },
  isId: (value: unknown): value is BuiltFieldId => typeof value === 'string' && ID.test(value),
  isName,
  /** A built field as its entry holds it, within its limits; null where it is none. */
  parse: (value: unknown): BuiltField | null => {
    if (!isRecord(value)) return null;
    const { type, name, rect, added } = value;
    if (typeof type !== 'string' || !(BUILT_FIELD_TYPES as readonly string[]).includes(type))
      return null;
    const kind = type as BuiltFieldType;
    const allowed = new Set([...BASE_KEYS, ...KEYS[kind], ...optionKeysOf(kind)]);
    if (Object.keys(value).some((key) => !allowed.has(key))) return null;
    const page = PageName.parse(value.page);
    if (!isName(name) || !page) return null;
    if (!Array.isArray(rect) || rect.length !== 4 || !rect.every(isCoordinate)) return null;
    const [left, bottom, right, top] = rect as [number, number, number, number];
    if (right <= left || top <= bottom) return null;
    if (!Number.isSafeInteger(added) || (added as number) < 0) return null;
    const general = heldOf(value, kind);
    if (!general) return null;
    const base = {
      name,
      page,
      rect: [left, bottom, right, top] as const,
      added: added as number,
      ...general,
    };
    switch (kind) {
      case 'tick-box':
      case 'radio': {
        const option = value.option ?? (kind === 'tick-box' ? BUILT_TICK_BOX_OPTION : undefined);
        return isText(option, PDF_FIELD_NAME_MAX_CHARS) ? { type: kind, ...base, option } : null;
      }
      case 'dropdown':
      case 'list': {
        const { options } = value;
        if (!Array.isArray(options) || options.length === 0) return null;
        if (options.length > PDF_FIELD_OPTIONS_MAX) return null;
        if (!options.every((option) => isText(option, PDF_FIELD_NAME_MAX_CHARS))) return null;
        const { optionValues } = value;
        if (optionValues === undefined) return { type: kind, ...base, options: [...options] };
        if (
          !Array.isArray(optionValues) ||
          optionValues.length > PDF_FIELD_OPTIONS_MAX ||
          !optionValues.every(
            (one) => typeof one === 'string' && one.length <= PDF_FIELD_NAME_MAX_CHARS,
          )
        )
          return null;
        return {
          type: kind,
          ...base,
          options: [...options],
          optionValues: optionValues as string[],
        };
      }
      case 'button': {
        const action = actionOf(value.action);
        return action ? { type: kind, ...base, action } : null;
      }
      case 'text': {
        const format =
          value.format === undefined ? undefined : BuiltFieldFormats.parse(value.format);
        const range =
          value.range === undefined ? undefined : BuiltFieldCalculations.parseRange(value.range);
        const calculation =
          value.calculation === undefined
            ? undefined
            : BuiltFieldCalculations.parse(value.calculation);
        if (format === null || range === null || calculation === null) return null;
        return {
          type: kind,
          ...base,
          ...(format ? { format } : {}),
          ...(range ? { range } : {}),
          ...(calculation ? { calculation } : {}),
        };
      }
      case 'date': {
        if (value.datePattern === undefined) return { type: kind, ...base };
        const datePattern = BuiltFieldFormats.parseDatePattern(value.datePattern);
        return datePattern ? { type: kind, ...base, datePattern } : null;
      }
      default:
        return { type: kind, ...base };
    }
  },
  /** A date field's pattern; a new one's where none is held. */
  datePattern: (field: BuiltField): BuiltFieldDatePattern =>
    field.datePattern ?? BUILT_FIELD_DATE_PATTERNS[0],
  /** A built field's General properties, each read whole. */
  general: (field: BuiltField): BuiltFieldGeneral => ({
    tooltip: field.tooltip ?? '',
    visibility: field.visibility ?? 'visible',
    readOnly: field.readOnly === true,
    required: field.required === true,
    locked: field.locked === true,
  }),
  /** A built field's Look, each read whole. */
  look: (field: BuiltField): BuiltFieldLook => BuiltFieldLooks.of(field),
  /** A built field's Options, each read whole as the panel shows them; a new field's where its type has none. */
  optionProperties: (field: BuiltField): BuiltFieldOptionProperties => {
    const options = BuiltFieldOptions.of(field.type, field);
    // A default option no longer among the options is none.
    return 'options' in field && !field.options.includes(options.defaultOption)
      ? { ...options, defaultOption: '' }
      : options;
  },
  /**
   * A dropdown's or a list's options as shown and stored, each stored value its shown name where none is given (read
   * leniently where the two lists differ in length); in alphabetical order of their shown names where sorted.
   */
  choices: (field: BuiltField): readonly BuiltFieldChoice[] => {
    if (!('options' in field)) return [];
    const choices = field.options.map((text, at) => ({
      text,
      value: field.optionValues?.[at] || text,
    }));
    return BuiltFieldOptions.of(field.type, field).sorted
      ? [...choices].sort((a, b) => a.text.localeCompare(b.text, 'en'))
      : choices;
  },
  /**
   * The types a field may change to, its own first: those of its family that hold the value filled, where one is;
   * its own alone for a type of no family (building-fields.md "Properties": Type).
   */
  typesFor: (
    field: BuiltField,
    value: string | readonly string[] | null,
  ): readonly BuiltFieldType[] => {
    const family = FAMILIES.find((types) => types.includes(field.type)) ?? [field.type];
    return [
      field.type,
      ...family.filter(
        (type) => type !== field.type && (value === null || holds(field, type, value)),
      ),
    ];
  },
  /**
   * A field changed to `type`: its name, page, box, time built, General properties, Look and the Options `type` has
   * too kept; a dropdown's and a list's options carried between them, a tick box's and a radio button's option; any
   * other type's own defaults.
   */
  retyped: (field: BuiltField, type: BuiltFieldType): BuiltField => {
    const base = {
      name: field.name,
      page: field.page,
      rect: field.rect,
      added: field.added,
      ...heldOf(withoutDefaultsOf(field, type), type)!,
    };
    const made = BuiltFields.made(type, base.name, base.page, base.rect, base.added);
    const carried =
      (type === 'tick-box' || type === 'radio') && 'option' in field
        ? { option: field.option }
        : (type === 'dropdown' || type === 'list') && 'options' in field
          ? {
              options: field.options,
              ...(field.optionValues ? { optionValues: field.optionValues } : {}),
            }
          : {};
    return { ...made, ...base, ...carried };
  },
  /**
   * The keys set and unset to give a field these properties, as its entry holds them: each held only where it is not
   * a new field's, and only those that differ from what it holds, so a change touches what it changes alone.
   */
  delta: (
    field: BuiltField,
    next: Partial<BuiltFieldProperties>,
  ): { readonly set: Readonly<Record<string, unknown>>; readonly unset: readonly string[] } => {
    const set: Record<string, unknown> = {};
    const unset: string[] = [];
    const defaults = defaultsOf(field.type);
    for (const key of Object.keys(next) as (keyof BuiltFieldProperties)[]) {
      const now = next[key] === defaults[key] ? undefined : next[key];
      if (now === (field as Partial<BuiltFieldProperties>)[key]) continue;
      if (now === undefined) unset.push(key);
      else set[key] = now;
    }
    return { set, unset };
  },
  /** A built field as its entry is put: plain values, whole. */
  written: (field: BuiltField): Readonly<Record<string, unknown>> => ({
    ...field,
    rect: [...field.rect],
    ...('options' in field ? { options: [...field.options] } : {}),
    ...('optionValues' in field && field.optionValues
      ? { optionValues: [...field.optionValues] }
      : {}),
    ...('action' in field && field.action !== 'reset' ? { action: { ...field.action } } : {}),
    ...(field.format ? { format: { ...field.format } } : {}),
    ...(field.range ? { range: { ...field.range } } : {}),
    ...(field.calculation
      ? {
          calculation:
            field.calculation.kind === 'simple'
              ? { ...field.calculation, fields: [...field.calculation.fields] }
              : { ...field.calculation },
        }
      : {}),
  }),
} as const;
