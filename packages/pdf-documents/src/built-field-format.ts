// A built field's Format (docs/specs/035-pdf-documents/building-fields.md "Properties": Format; live-editing-and-storage.md
// "The layout"): a text field's number, percentage, time, special or input mask format, and a date field's pattern;
// each read within the choices offered, and written as the format and keystroke calls Acrobat's own dialog writes
// ("In the file"), which LiveDoc recognises again (fields.md "Formats and calculations"). Pure.
import { isRecord } from './header-footer';
import { PDF_FIELD_NAME_MAX_CHARS } from './limits';

/** Acrobat's separator styles, by the number it writes: 1,234.56; 1234.56; 1.234,56; 1234,56; 1'234.56. */
export const BUILT_FIELD_SEPARATORS = [0, 1, 2, 3, 4] as const;
export type BuiltFieldSeparator = (typeof BUILT_FIELD_SEPARATORS)[number];

/** Acrobat's negative styles offered: a minus, or brackets; its red styles draw a colour LiveDoc never draws. */
export const BUILT_FIELD_NEGATIVES = [0, 2] as const;
export type BuiltFieldNegatives = (typeof BUILT_FIELD_NEGATIVES)[number];

/** The currencies offered; empty for none. */
export const BUILT_FIELD_CURRENCIES = ['', '€', '$', '£', '¥', 'CHF', 'kr'] as const;

/** A number's decimals: 0 to this. */
export const BUILT_FIELD_MAX_DECIMALS = 10;

/** `AFTime_FormatEx`'s patterns offered. */
export const BUILT_FIELD_TIME_PATTERNS = ['HH:MM', 'h:MM tt', 'HH:MM:ss', 'h:MM:ss tt'] as const;

/** `AFSpecial_Format`'s formats, by the number Acrobat writes: zip code, zip + 4, phone number, social security. */
export const BUILT_FIELD_SPECIALS = ['zip', 'zip4', 'phone', 'ssn'] as const;
export type BuiltFieldSpecial = (typeof BUILT_FIELD_SPECIALS)[number];

/** A date field's patterns offered; the first a new one's (default). */
export const BUILT_FIELD_DATE_PATTERNS = [
  'yyyy-mm-dd',
  'dd/mm/yyyy',
  'mm/dd/yyyy',
  'd mmmm yyyy',
  'mmmm d, yyyy',
  'dd-mmm-yyyy',
  'dd.mm.yyyy',
] as const;
export type BuiltFieldDatePattern = (typeof BUILT_FIELD_DATE_PATTERNS)[number];

export type BuiltFieldFormat =
  | {
      readonly kind: 'number';
      readonly decimals: number;
      readonly separator: BuiltFieldSeparator;
      readonly negatives: BuiltFieldNegatives;
      readonly currency: string;
      readonly currencyFirst: boolean;
    }
  | { readonly kind: 'percent'; readonly decimals: number; readonly separator: BuiltFieldSeparator }
  | { readonly kind: 'time'; readonly pattern: string }
  | { readonly kind: 'special'; readonly special: BuiltFieldSpecial }
  | { readonly kind: 'mask'; readonly mask: string };

/** A format's kind, as the Format tab lists it. */
export type BuiltFieldFormatKind = BuiltFieldFormat['kind'];

/** (default) Each kind's format as first chosen: 2 decimals, Acrobat's first separator, a minus, no currency. */
export const BUILT_FIELD_FORMAT_STARTS: Readonly<Record<BuiltFieldFormatKind, BuiltFieldFormat>> = {
  number: {
    kind: 'number',
    decimals: 2,
    separator: 0,
    negatives: 0,
    currency: '',
    currencyFirst: true,
  },
  percent: { kind: 'percent', decimals: 2, separator: 0 },
  time: { kind: 'time', pattern: 'HH:MM' },
  special: { kind: 'special', special: 'zip' },
  mask: { kind: 'mask', mask: '99999' },
};

const isOneOf = (list: readonly unknown[], value: unknown): boolean => list.includes(value);
const isDecimals = (value: unknown): value is number =>
  Number.isInteger(value) &&
  (value as number) >= 0 &&
  (value as number) <= BUILT_FIELD_MAX_DECIMALS;
const has = (value: Readonly<Record<string, unknown>>, keys: readonly string[]): boolean =>
  Object.keys(value).length === keys.length && keys.every((key) => key in value);

/** A JavaScript string literal of `text`, as Acrobat writes one. */
const literal = (text: string): string => JSON.stringify(text);

/** Acrobat's script calls for a format, by the event each answers. */
export type FormatScripts = { readonly format: string; readonly keystroke: string };

export const BuiltFieldFormats = {
  /** A text field's format as its entry holds it; null where it is malformed or not offered. */
  parse: (value: unknown): BuiltFieldFormat | null => {
    if (!isRecord(value)) return null;
    switch (value.kind) {
      case 'number':
        return has(value, [
          'kind',
          'decimals',
          'separator',
          'negatives',
          'currency',
          'currencyFirst',
        ]) &&
          isDecimals(value.decimals) &&
          isOneOf(BUILT_FIELD_SEPARATORS, value.separator) &&
          isOneOf(BUILT_FIELD_NEGATIVES, value.negatives) &&
          isOneOf(BUILT_FIELD_CURRENCIES, value.currency) &&
          typeof value.currencyFirst === 'boolean'
          ? (value as BuiltFieldFormat)
          : null;
      case 'percent':
        return has(value, ['kind', 'decimals', 'separator']) &&
          isDecimals(value.decimals) &&
          isOneOf(BUILT_FIELD_SEPARATORS, value.separator)
          ? (value as BuiltFieldFormat)
          : null;
      case 'time':
        return has(value, ['kind', 'pattern']) && isOneOf(BUILT_FIELD_TIME_PATTERNS, value.pattern)
          ? (value as BuiltFieldFormat)
          : null;
      case 'special':
        return has(value, ['kind', 'special']) && isOneOf(BUILT_FIELD_SPECIALS, value.special)
          ? (value as BuiltFieldFormat)
          : null;
      case 'mask':
        return has(value, ['kind', 'mask']) &&
          typeof value.mask === 'string' &&
          value.mask.length > 0 &&
          value.mask.length <= PDF_FIELD_NAME_MAX_CHARS
          ? (value as BuiltFieldFormat)
          : null;
      default:
        return null;
    }
  },
  /** A date field's pattern as its entry holds it; null where it is none offered or the new field's own. */
  parseDatePattern: (value: unknown): BuiltFieldDatePattern | null =>
    value !== BUILT_FIELD_DATE_PATTERNS[0] && isOneOf(BUILT_FIELD_DATE_PATTERNS, value)
      ? (value as BuiltFieldDatePattern)
      : null,
  /** The format and keystroke calls Acrobat's Format dialog writes for a text field's format. */
  scripts: (format: BuiltFieldFormat): FormatScripts => {
    switch (format.kind) {
      case 'number': {
        const args = `${format.decimals}, ${format.separator}, ${format.negatives}, 0, ${literal(format.currency)}, ${format.currencyFirst}`;
        return { format: `AFNumber_Format(${args});`, keystroke: `AFNumber_Keystroke(${args});` };
      }
      case 'percent': {
        const args = `${format.decimals}, ${format.separator}`;
        return { format: `AFPercent_Format(${args});`, keystroke: `AFPercent_Keystroke(${args});` };
      }
      case 'time':
        return {
          format: `AFTime_FormatEx(${literal(format.pattern)});`,
          keystroke: `AFTime_KeystrokeEx(${literal(format.pattern)});`,
        };
      case 'special': {
        const psf = BUILT_FIELD_SPECIALS.indexOf(format.special);
        return { format: `AFSpecial_Format(${psf});`, keystroke: `AFSpecial_Keystroke(${psf});` };
      }
      case 'mask': {
        const call = `AFSpecial_KeystrokeEx(${literal(format.mask)});`;
        return { format: call, keystroke: call };
      }
    }
  },
  /** The format and keystroke calls of a date field's pattern. */
  dateScripts: (pattern: string): FormatScripts => ({
    format: `AFDate_FormatEx(${literal(pattern)});`,
    keystroke: `AFDate_KeystrokeEx(${literal(pattern)});`,
  }),
} as const;
