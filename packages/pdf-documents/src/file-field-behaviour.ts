// A field of the file's Format, Validate and Calculate as read (docs/specs/035-pdf-documents/building-fields.md "A
// field of the file": Format, Validate and Calculate): its own scripts recognised as fields.md "Formats and
// calculations" says, shown on the panel's choices; a format the panel cannot show kept apart to show as one more
// choice; a script not understood kept, by the tab that shows it, as its custom script. Pure: the engine hands the
// scripts it read as text.
import {
  BUILT_FIELD_CURRENCIES,
  BUILT_FIELD_DATE_PATTERNS,
  BUILT_FIELD_MAX_DECIMALS,
  BUILT_FIELD_SEPARATORS,
  BUILT_FIELD_SPECIALS,
  BUILT_FIELD_TIME_PATTERNS,
  type BuiltFieldDatePattern,
  type BuiltFieldFormat,
  type BuiltFieldSeparator,
} from './built-field-format';
import type { BuiltFieldCalculation, BuiltFieldRange } from './built-field-calculation';
import { FieldBehaviour, type FieldFormat, type FieldScripts } from './field-scripts';
import { notationText } from './field-scripts/parse';
import { PDF_FIELD_NAME_MAX_CHARS } from './limits';

/** The tabs a field's scripts show on: Format (its format and keystroke), Validate and Calculate. */
export const FILE_FIELD_SCRIPT_TABS = ['format', 'validate', 'calculate'] as const;
export type FileFieldScriptTab = (typeof FILE_FIELD_SCRIPT_TABS)[number];

/** A place of a file's field's scripts as read, on the panel's choices. */
export type FileFieldScriptsRead = {
  /** A text field's format on the panel's choices; null for none, or one the panel cannot show. */
  readonly format: BuiltFieldFormat | null;
  /** Whether its format is a date's, which makes it a date field. */
  readonly date: boolean;
  /** A date field's pattern among those offered; null where it is none offered. */
  readonly datePattern: BuiltFieldDatePattern | null;
  readonly range: BuiltFieldRange | null;
  readonly calculation: BuiltFieldCalculation | null;
  /** The scripts not understood, as the file wrote them, by the tab that shows them. */
  readonly custom: Partial<Record<FileFieldScriptTab, readonly string[]>>;
  /** What the panel cannot show, as a person reads it: "Number", "mmm d, yyyy". */
  readonly theFiles: Partial<Record<'format' | 'datePattern', string>>;
};

export const NO_FILE_FIELD_SCRIPTS: FileFieldScriptsRead = {
  format: null,
  date: false,
  datePattern: null,
  range: null,
  calculation: null,
  custom: {},
  theFiles: {},
};

/** Each format kind as the Format tab names it. */
const KIND_NAMES: Readonly<Record<FieldFormat['kind'], string>> = {
  number: 'Number',
  percent: 'Percentage',
  date: 'Date',
  time: 'Time',
  special: 'Special',
  mask: 'Special',
};

const isOneOf = (list: readonly unknown[], value: unknown): boolean => list.includes(value);
const fitsDecimals = (decimals: number) =>
  Number.isInteger(decimals) && decimals >= 0 && decimals <= BUILT_FIELD_MAX_DECIMALS;

/** A red negative style is drawn with its minus or its brackets (fields.md "Formats and calculations"). */
const NEGATIVES: Readonly<Record<number, 0 | 2>> = { 0: 0, 1: 0, 2: 2, 3: 2 };

/** A recognised text format on the panel's choices; null where the panel cannot show it as it is. */
function onChoices(format: FieldFormat): BuiltFieldFormat | null {
  switch (format.kind) {
    case 'number': {
      const negatives = NEGATIVES[format.negStyle];
      return fitsDecimals(format.decimals) &&
        isOneOf(BUILT_FIELD_SEPARATORS, format.sepStyle) &&
        negatives !== undefined &&
        isOneOf(BUILT_FIELD_CURRENCIES, format.currency)
        ? {
            kind: 'number',
            decimals: format.decimals,
            separator: format.sepStyle as BuiltFieldSeparator,
            negatives,
            currency: format.currency,
            // With no currency, its side is the new format's.
            currencyFirst: format.currency === '' ? true : format.currencyFirst,
          }
        : null;
    }
    case 'percent':
      return fitsDecimals(format.decimals) &&
        isOneOf(BUILT_FIELD_SEPARATORS, format.sepStyle) &&
        !format.percentFirst
        ? {
            kind: 'percent',
            decimals: format.decimals,
            separator: format.sepStyle as BuiltFieldSeparator,
          }
        : null;
    case 'time':
      return isOneOf(BUILT_FIELD_TIME_PATTERNS, format.format)
        ? { kind: 'time', pattern: format.format }
        : null;
    case 'special': {
      const special = BUILT_FIELD_SPECIALS[format.psf];
      return special ? { kind: 'special', special } : null;
    }
    case 'mask':
      return format.mask.length <= PDF_FIELD_NAME_MAX_CHARS
        ? { kind: 'mask', mask: format.mask }
        : null;
    default:
      return null;
  }
}

/** Whether one script of an event is understood: empty, or read as one of the recognised calls. */
const understood = (event: keyof FieldScripts, script: string): boolean =>
  script.trim() === '' ||
  FieldBehaviour.read({ keystroke: '', format: '', validate: '', calculate: '', [event]: script })
    .scripted === 0;

/** The formula of a simplified field notation, as written between Acrobat's markers. */
const formulaOf = (script: string): string => (notationText(script) ?? '').trim();

export const FileFieldBehaviours = {
  /** A place's scripts as read (building-fields.md "A field of the file": Format, Validate and Calculate). */
  read: (scripts: FieldScripts): FileFieldScriptsRead => {
    const behaviour = FieldBehaviour.read(scripts);
    const custom = Object.fromEntries(
      (
        [
          ['format', ['format', 'keystroke']],
          ['validate', ['validate']],
          ['calculate', ['calculate']],
        ] as const
      ).flatMap(([tab, events]) => {
        const held = events
          .filter((event) => !understood(event, scripts[event]))
          .map((event) => scripts[event]);
        return held.length > 0 ? [[tab, held]] : [];
      }),
    );
    const { format, check, range, calculation } = behaviour;
    const date = format?.kind === 'date';
    const pattern =
      date && isOneOf(BUILT_FIELD_DATE_PATTERNS, format.format) ? format.format : null;
    const shown = format && !date ? onChoices(format) : null;
    // A format, or a keystroke check alone, the panel cannot show.
    const kept = format ?? check;
    const theFiles = date
      ? pattern === null
        ? { datePattern: format.format }
        : {}
      : kept && !shown
        ? { format: KIND_NAMES[kept.kind] }
        : {};
    return {
      format: shown,
      date,
      datePattern: pattern as BuiltFieldDatePattern | null,
      range,
      calculation: !calculation
        ? null
        : calculation.kind === 'simple'
          ? { kind: 'simple', fn: calculation.fn, fields: [...calculation.fields] }
          : { kind: 'formula', formula: formulaOf(scripts.calculate) },
      custom,
      theFiles,
    };
  },
} as const;
