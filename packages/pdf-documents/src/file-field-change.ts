// A field of the file changed here (docs/specs/035-pdf-documents/building-fields.md "A field of the file";
// live-editing-and-storage.md "The layout"): each place of a file's field is the `fields` root's entry by its widget's
// object name, holding only what was changed there, each a whole value, the file's own default too. Pure: the surface
// reads a place through here, and the file shown and the bake write what it holds onto the field's own keys.
import {
  BUILT_FIELD_VISIBILITIES,
  type BuiltField,
  type BuiltFieldChoice,
  type BuiltFieldGeneral,
  type BuiltFieldVisibility,
} from './built-field';
import {
  BUILT_FIELD_LOOK,
  BUILT_FIELD_LOOK_KEYS,
  BuiltFieldLooks,
  type BuiltFieldLook,
} from './built-field-look';
import {
  BUILT_FIELD_OPTION_KEYS,
  BuiltFieldOptions,
  optionDefaultsOf,
  type BuiltFieldOptionProperties,
} from './built-field-option-properties';
import {
  BuiltFieldCalculations,
  type BuiltFieldCalculation,
  type BuiltFieldRange,
} from './built-field-calculation';
import {
  BUILT_FIELD_DATE_PATTERNS,
  BuiltFieldFormats,
  type BuiltFieldDatePattern,
  type BuiltFieldFormat,
} from './built-field-format';
import type { PageField } from './file-field';
import { NO_FILE_FIELD_SCRIPTS, type FileFieldScriptsRead } from './file-field-behaviour';
import type { FileFieldLook } from './file-field-look';
import type { FileFieldProperties } from './file-field-options';
import {
  PDF_FIELD_NAME_MAX_CHARS,
  PDF_FIELD_OPTIONS_MAX,
  PDF_MAX_COORDINATE,
  PDF_NAME_MAX_CHARS,
} from './limits';
import type { ObjectBounds } from './object-place';
import type { PageName } from './page-name';

/** A place of a file's field: its widget's object number in the stored file, `o:<n>`. */
export type FileFieldPlaceId = string;

/** What was changed of a place of a file's field, each a whole value; absent where the file's own stands. */
export type FileFieldChange = Partial<BuiltFieldLook> &
  Partial<BuiltFieldOptionProperties> & {
    /** A dropdown's or a list's options whole, each its shown name and stored value. */
    readonly choices?: readonly BuiltFieldChoice[];
    readonly tooltip?: string;
    readonly visibility?: BuiltFieldVisibility;
    readonly readOnly?: boolean;
    readonly required?: boolean;
    readonly locked?: boolean;
    /** A text field's Format, Validate and Calculate, null for None: the field's scripts of each taken away. */
    readonly format?: BuiltFieldFormat | null;
    /** A date field's pattern; `format` stands over it where both are held. */
    readonly datePattern?: BuiltFieldDatePattern;
    readonly range?: BuiltFieldRange | null;
    readonly calculation?: BuiltFieldCalculation | null;
    /** The place's box moved or resized, `[left, bottom, right, top]` in page space: its widget's `Rect`. */
    readonly rect?: ObjectBounds;
  };

/** The properties that are the field's, reaching every place it shows; the rest are each place's. */
const SHARED: readonly string[] = [
  'tooltip',
  'readOnly',
  'required',
  ...BUILT_FIELD_LOOK_KEYS,
  ...BUILT_FIELD_OPTION_KEYS.filter((key) => key !== 'ticked'),
  'choices',
  'format',
  'datePattern',
  'range',
  'calculation',
];

/** A place's Format, Validate and Calculate as they now stand: the file's, its changes over them. */
export type FileFieldScriptsHeld = Pick<
  FileFieldScriptsRead,
  'format' | 'date' | 'datePattern' | 'range' | 'calculation'
>;

/** A held value, or null for None; undefined where it is malformed. */
const orNone = <T>(value: unknown, parse: (value: unknown) => T | null): T | null | undefined =>
  value === null ? null : (parse(value) ?? undefined);

/** A dropdown's or a list's options: 1 to PDF_FIELD_OPTIONS_MAX, each shown name its own; undefined where malformed. */
function choicesOf(value: unknown): readonly BuiltFieldChoice[] | undefined {
  if (!Array.isArray(value) || value.length < 1 || value.length > PDF_FIELD_OPTIONS_MAX)
    return undefined;
  const fits = value.every(
    (each) =>
      isRecord(each) &&
      typeof each.text === 'string' &&
      typeof each.value === 'string' &&
      each.text.length >= 1 &&
      each.text.length <= PDF_FIELD_NAME_MAX_CHARS &&
      each.value.length <= PDF_FIELD_NAME_MAX_CHARS,
  );
  const choices = fits ? (value as BuiltFieldChoice[]) : [];
  return fits && new Set(choices.map(({ text }) => text)).size === choices.length
    ? choices.map(({ text, value: stored }) => ({ text, value: stored }))
    : undefined;
}

const ID = /^o:([1-9][0-9]{0,9})$/;

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A box of some area within PDF_MAX_COORDINATE of the origin; undefined where it is none. */
function boxOf(value: unknown): ObjectBounds | undefined {
  if (!Array.isArray(value) || value.length !== 4) return undefined;
  if (
    !value.every(
      (n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= PDF_MAX_COORDINATE,
    )
  )
    return undefined;
  const [left, bottom, right, top] = value as [number, number, number, number];
  return right > left && top > bottom ? [left, bottom, right, top] : undefined;
}

export const FileFieldChanges = {
  idOf: (objectNumber: number): FileFieldPlaceId => `o:${objectNumber}`,
  isId: (value: unknown): value is FileFieldPlaceId => typeof value === 'string' && ID.test(value),
  /** The object number a place's name holds; null where it is no place's name. */
  objectNumber: (id: string): number | null => {
    const match = ID.exec(id);
    return match ? Number(match[1]) : null;
  },

  /** What an entry holds, each property within its bounds, one malformed read as none; null where it is no entry. */
  parse: (value: unknown): FileFieldChange | null => {
    if (!isRecord(value)) return null;
    const { tooltip, visibility, readOnly, required, locked, rect } = value;
    const flag = (held: unknown) => (typeof held === 'boolean' ? held : undefined);
    const read = {
      tooltip:
        typeof tooltip === 'string' && tooltip.length <= PDF_NAME_MAX_CHARS ? tooltip : undefined,
      visibility: (BUILT_FIELD_VISIBILITIES as readonly unknown[]).includes(visibility)
        ? (visibility as BuiltFieldVisibility)
        : undefined,
      readOnly: flag(readOnly),
      required: flag(required),
      locked: flag(locked),
      rect: boxOf(rect),
      ...Object.fromEntries(
        BUILT_FIELD_LOOK_KEYS.map((key) => [
          key,
          BuiltFieldLooks.valid(key, value[key]) ? value[key] : undefined,
        ]),
      ),
      ...Object.fromEntries(
        BUILT_FIELD_OPTION_KEYS.map((key) => [
          key,
          BuiltFieldOptions.valid(key, value[key]) ? value[key] : undefined,
        ]),
      ),
      choices: choicesOf(value.choices),
      format: orNone(value.format, BuiltFieldFormats.parse),
      datePattern: (BUILT_FIELD_DATE_PATTERNS as readonly unknown[]).includes(value.datePattern)
        ? (value.datePattern as BuiltFieldDatePattern)
        : undefined,
      range: orNone(value.range, BuiltFieldCalculations.parseRange),
      calculation: orNone(value.calculation, BuiltFieldCalculations.parse),
    };
    return Object.fromEntries(Object.entries(read).filter(([, held]) => held !== undefined));
  },

  /** A place's General properties as the file says, its changes over them. */
  general: (place: PageField, change: FileFieldChange): BuiltFieldGeneral => ({
    tooltip: change.tooltip ?? place.label,
    visibility: change.visibility ?? place.visibility,
    readOnly: change.readOnly ?? place.readOnly,
    required: change.required ?? place.required,
    locked: change.locked ?? false,
  }),

  /** A place's Look as the file says (a new field's where none was read), its changes over it. */
  look: (read: FileFieldLook | undefined, change: FileFieldChange): BuiltFieldLook =>
    Object.fromEntries(
      BUILT_FIELD_LOOK_KEYS.map((key) => [
        key,
        change[key] ?? (read?.look ?? BUILT_FIELD_LOOK)[key],
      ]),
    ) as BuiltFieldLook,

  /** A place's Options as the file says (a new field's where none was read), its changes over it. */
  options: (
    type: PageField['type'],
    read: FileFieldProperties | undefined,
    change: FileFieldChange,
  ): BuiltFieldOptionProperties => {
    const own = read?.options ?? optionDefaultsOf(type === 'radio' ? 'radio' : 'text');
    return Object.fromEntries(
      BUILT_FIELD_OPTION_KEYS.map((key) => [key, change[key] ?? own[key]]),
    ) as BuiltFieldOptionProperties;
  },

  /** A dropdown's or a list's options as the file says, its changes over them; its labels where none was read. */
  choices: (
    place: PageField,
    read: FileFieldProperties | undefined,
    change: FileFieldChange,
  ): readonly BuiltFieldChoice[] =>
    change.choices ??
    (read && read.choices.length > 0
      ? read.choices
      : place.options.map(({ label }) => ({ text: label, value: label }))),

  /**
   * A place's Format, Validate and Calculate as the file says, its changes over them: a format held, None too, stands
   * over a date's pattern, so a field whose date format was taken away is a text field.
   */
  scripts: (
    read: FileFieldScriptsRead | undefined,
    change: FileFieldChange,
  ): FileFieldScriptsHeld => {
    const own = read ?? NO_FILE_FIELD_SCRIPTS;
    const shape =
      change.format !== undefined
        ? { format: change.format, date: false, datePattern: null }
        : change.datePattern !== undefined
          ? { format: null, date: true, datePattern: change.datePattern }
          : { format: own.format, date: own.date, datePattern: own.datePattern };
    return {
      ...shape,
      range: change.range === undefined ? own.range : change.range,
      calculation: change.calculation === undefined ? own.calculation : change.calculation,
    };
  },

  /** The properties of `next` that differ from those shown, each set as a whole value; none is ever unset. */
  delta: (
    shown: Partial<BuiltFieldGeneral & BuiltFieldLook & BuiltFieldOptionProperties>,
    next: Partial<BuiltFieldGeneral & BuiltFieldLook & BuiltFieldOptionProperties>,
  ): { readonly set: FileFieldChange; readonly unset: readonly string[] } => ({
    set: Object.fromEntries(
      Object.entries(next).filter(
        ([key, value]) => value !== undefined && shown[key as keyof typeof shown] !== value,
      ),
    ),
    unset: [],
  }),

  /** The field's own properties of a change, which every place of the field takes. */
  shared: (change: FileFieldChange): FileFieldChange =>
    Object.fromEntries(Object.entries(change).filter(([key]) => SHARED.includes(key))),

  /**
   * A place read as a field of its type, for the surface that shows and changes fields: its name, page, box and
   * General and Look as the file says with its changes over them, the look held where it is not a new field's; what its
   * type holds from the file (a tick box's on value, a choice's options). Never written: the file's own field is.
   */
  asBuilt: (
    place: PageField,
    page: PageName,
    change: FileFieldChange,
    read?: FileFieldProperties,
  ): BuiltField => {
    const general = FileFieldChanges.general(place, change);
    const look = FileFieldChanges.look(read, change);
    const options = FileFieldChanges.options(place.type, read, change);
    const defaults = optionDefaultsOf(place.type === 'radio' ? 'radio' : 'text');
    const base = {
      name: place.name,
      page,
      rect: change.rect ?? place.rect,
      added: 0,
      ...(general.tooltip ? { tooltip: general.tooltip } : {}),
      ...(general.visibility === 'visible' ? {} : { visibility: general.visibility }),
      ...(general.readOnly ? { readOnly: true as const } : {}),
      ...(general.required ? { required: true as const } : {}),
      ...(general.locked ? { locked: true as const } : {}),
      ...Object.fromEntries(
        BUILT_FIELD_LOOK_KEYS.flatMap((key) =>
          look[key] === BUILT_FIELD_LOOK[key] ? [] : [[key, look[key]]],
        ),
      ),
      ...Object.fromEntries(
        BUILT_FIELD_OPTION_KEYS.flatMap((key) =>
          options[key] === defaults[key] ? [] : [[key, options[key]]],
        ),
      ),
    };
    switch (place.type) {
      case 'tick-box':
      case 'radio':
        return { ...base, type: place.type, option: place.onValue };
      case 'dropdown':
      case 'list': {
        const choices = FileFieldChanges.choices(place, read, change);
        const values = choices.map(({ text, value }) => (value === text ? '' : value));
        return {
          ...base,
          type: place.type,
          options: choices.map(({ text }) => text),
          ...(values.some((value) => value !== '') ? { optionValues: values } : {}),
        };
      }
      case 'button':
        return { ...base, type: 'button', action: 'reset' };
      case 'text': {
        // A text field formatted as a date is a date field (building-fields.md "A field of the file": Format).
        const held = FileFieldChanges.scripts(read?.scripts, change);
        const checks = {
          ...(held.range ? { range: held.range } : {}),
          ...(held.calculation ? { calculation: held.calculation } : {}),
        };
        return held.date
          ? {
              ...base,
              type: 'date',
              ...(held.datePattern ? { datePattern: held.datePattern } : {}),
              ...checks,
            }
          : { ...base, type: 'text', ...(held.format ? { format: held.format } : {}), ...checks };
      }
      default:
        return { ...base, type: place.type };
    }
  },
} as const;
