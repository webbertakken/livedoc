// A field's behaviour as LiveDoc reads it from its scripts (docs/specs/035-pdf-documents/fields.md "Formats and
// calculations", F11): the format it shows its value in, the check a value left meets, the range it validates and the
// calculation that fills it, each recognised as a call to one of Acrobat's own functions with literal arguments and
// answered by LiveDoc's own function of that name. A script not understood is counted, and runs nowhere.
import {
  DATE_FORMATS,
  formatDate,
  isPlainDate,
  namedFormat,
  printDate,
  readDate,
  TIME_FORMATS,
} from './dates';
import { formatNumber, formatPercent, leftNumber, makeNumber } from './numbers';
import {
  parseCall,
  parseNotation,
  type Notation,
  type ScriptArgument,
  type ScriptCall,
} from './parse';
import { formatSpecial, leftMask, leftSpecial, maskExample, specialMask } from './special';

export type FieldFormat =
  | {
      readonly kind: 'number';
      readonly decimals: number;
      readonly sepStyle: number;
      readonly negStyle: number;
      readonly currency: string;
      readonly currencyFirst: boolean;
    }
  | {
      readonly kind: 'percent';
      readonly decimals: number;
      readonly sepStyle: number;
      readonly percentFirst: boolean;
    }
  | { readonly kind: 'date' | 'time'; readonly format: string }
  | { readonly kind: 'special'; readonly psf: number }
  // An input mask, which Acrobat's dialog writes as the format too: the value shows as typed.
  | { readonly kind: 'mask'; readonly mask: string };

export type FieldCheck =
  | { readonly kind: 'number'; readonly sepStyle: number }
  | { readonly kind: 'date' | 'time'; readonly format: string }
  | { readonly kind: 'special'; readonly psf: number }
  | { readonly kind: 'mask'; readonly mask: string };

/** A number's range: at least `least`, at most `most`; null for no bound. */
export type FieldRange = { readonly least: number | null; readonly most: number | null };

export type SimpleFunction = 'SUM' | 'PRD' | 'AVG' | 'MIN' | 'MAX';
export type FieldCalculation =
  | { readonly kind: 'simple'; readonly fn: SimpleFunction; readonly fields: readonly string[] }
  | { readonly kind: 'notation'; readonly notation: Notation };

export type FieldBehaviour = {
  readonly format: FieldFormat | null;
  readonly check: FieldCheck | null;
  readonly range: FieldRange | null;
  readonly calculation: FieldCalculation | null;
  /** How many of the field's scripts LiveDoc does not understand. */
  readonly scripted: number;
};

/** A field's scripts as the file writes them, by the event each answers; empty for none. */
export type FieldScripts = {
  readonly keystroke: string;
  readonly format: string;
  readonly validate: string;
  readonly calculate: string;
};

/** Why a value left was refused, and the reason said beside its field (fields.md "Errors"). */
export type FieldRefusal = { readonly reason: 'format' | 'validate'; readonly message: string };

const NOTHING: FieldBehaviour = {
  format: null,
  check: null,
  range: null,
  calculation: null,
  scripted: 0,
};
const SIMPLE: readonly SimpleFunction[] = ['SUM', 'PRD', 'AVG', 'MIN', 'MAX'];
/** The moment an example is written at (fields.md "Formats and calculations"): 21 November 2026, 14:02. */
const EXAMPLE = { year: 2026, month: 10, day: 21, hours: 14, minutes: 2, seconds: 0 };

const isNumber = (arg: ScriptArgument | undefined): arg is number => typeof arg === 'number';
const isText = (arg: ScriptArgument | undefined): arg is string => typeof arg === 'string';
const truthy = (arg: ScriptArgument | undefined): boolean =>
  arg === true || (typeof arg === 'number' && arg !== 0);
const numberOrText = (arg: ScriptArgument | undefined): arg is number | string =>
  isNumber(arg) || isText(arg);

/** A call's arguments as a number format's; null where they are not. */
function numberFormat({ args }: ScriptCall): Extract<FieldFormat, { kind: 'number' }> | null {
  const [decimals, sepStyle, negStyle, , currency = '', first = false] = args;
  if (!isNumber(decimals) || !isNumber(sepStyle) || !isNumber(negStyle) || !isText(currency))
    return null;
  return {
    kind: 'number',
    decimals,
    sepStyle,
    negStyle,
    currency,
    currencyFirst: truthy(first),
  };
}

function formatOf(call: ScriptCall): FieldFormat | null {
  const [first, second, third] = call.args;
  switch (call.name) {
    case 'AFNumber_Format':
      return numberFormat(call);
    case 'AFPercent_Format':
      return isNumber(first) && isNumber(second)
        ? { kind: 'percent', decimals: first, sepStyle: second, percentFirst: truthy(third) }
        : null;
    case 'AFDate_FormatEx':
    case 'AFDate_Format':
    case 'AFTime_FormatEx':
    case 'AFTime_Format': {
      const time = call.name.startsWith('AFTime');
      const format = numberOrText(first)
        ? namedFormat(first, time ? TIME_FORMATS : DATE_FORMATS)
        : null;
      return format ? { kind: time ? 'time' : 'date', format } : null;
    }
    case 'AFSpecial_Format':
      return isNumber(first) && specialMask(first) ? { kind: 'special', psf: first } : null;
    case 'AFSpecial_KeystrokeEx':
      return isText(first) && first !== '' ? { kind: 'mask', mask: first } : null;
    default:
      return null;
  }
}

function checkOf(call: ScriptCall): FieldCheck | null {
  const [first, second] = call.args;
  switch (call.name) {
    case 'AFNumber_Keystroke':
    case 'AFPercent_Keystroke':
      return isNumber(first) && isNumber(second) ? { kind: 'number', sepStyle: second } : null;
    case 'AFDate_KeystrokeEx':
    case 'AFDate_Keystroke':
    case 'AFTime_KeystrokeEx':
    case 'AFTime_Keystroke': {
      const time = call.name.startsWith('AFTime');
      const format = numberOrText(first)
        ? namedFormat(first, time ? TIME_FORMATS : DATE_FORMATS)
        : null;
      return format ? { kind: time ? 'time' : 'date', format } : null;
    }
    case 'AFSpecial_Keystroke':
      return isNumber(first) && specialMask(first) ? { kind: 'special', psf: first } : null;
    case 'AFSpecial_KeystrokeEx':
      return isText(first) && first !== '' ? { kind: 'mask', mask: first } : null;
    default:
      return null;
  }
}

function rangeOf(call: ScriptCall): FieldRange | null {
  if (call.name !== 'AFRange_Validate') return null;
  const [above, least, below, most] = call.args;
  const bound = (on: ScriptArgument | undefined, n: ScriptArgument | undefined) =>
    truthy(on) && numberOrText(n) ? makeNumber(n) : null;
  const range = { least: bound(above, least), most: bound(below, most) };
  return range.least === null && range.most === null ? null : range;
}

function calculationOf(script: string): FieldCalculation | null {
  const notation = parseNotation(script);
  if (notation) return { kind: 'notation', notation };
  const call = parseCall(script);
  if (call?.name !== 'AFSimple_Calculate') return null;
  const [fn, fields] = call.args;
  if (!isText(fn) || !SIMPLE.includes(fn as SimpleFunction)) return null;
  const names = isText(fields) ? fields.split(/, ?/) : Array.isArray(fields) ? fields : null;
  return names ? { kind: 'simple', fn: fn as SimpleFunction, fields: names } : null;
}

/** Reads one script with `read`: what it understood, and whether a script there was not understood. */
function understood<T>(script: string, read: (call: ScriptCall) => T | null): [T | null, number] {
  if (script.trim() === '') return [null, 0];
  const call = parseCall(script);
  const read_ = call ? read(call) : null;
  return [read_, read_ === null ? 1 : 0];
}

const dateMessage = (format: string, time: boolean): string =>
  `Enter a ${time ? 'time' : 'date'} like ${printDate(format, EXAMPLE)}.`;
const rangeMessage = ({ least, most }: FieldRange): string =>
  least !== null && most !== null
    ? `Enter a number from ${least} to ${most}.`
    : least !== null
      ? `Enter a number of at least ${least}.`
      : `Enter a number of at most ${most}.`;

export const FieldBehaviour = {
  none: (): FieldBehaviour => NOTHING,

  /** A field's behaviour from its scripts: what each is understood as, and how many are not understood. */
  read: (scripts: FieldScripts): FieldBehaviour => {
    const [format, a] = understood(scripts.format, formatOf);
    const [check, b] = understood(scripts.keystroke, checkOf);
    const [range, c] = understood(scripts.validate, rangeOf);
    const calculate = scripts.calculate.trim();
    const calculation = calculate === '' ? null : calculationOf(calculate);
    const d = calculate !== '' && calculation === null ? 1 : 0;
    return { format, check, range, calculation, scripted: a + b + c + d };
  },

  /** The value as its format shows it; as it is where it has none. */
  shown: (behaviour: FieldBehaviour, value: string): string => {
    const { format } = behaviour;
    if (!format) return value;
    switch (format.kind) {
      case 'number':
        return formatNumber(
          value,
          format.decimals,
          format.sepStyle,
          format.negStyle,
          format.currency,
          format.currencyFirst,
        );
      case 'percent':
        return formatPercent(value, format.decimals, format.sepStyle, format.percentFirst);
      case 'date':
      case 'time':
        return formatDate(value, format.format);
      case 'mask':
        return value;
      default:
        return formatSpecial(value, format.psf) ?? value;
    }
  },

  /**
   * A value left in the field, checked by its keystroke function then its range: the value held (a comma style's
   * number written with a point), or why it was refused.
   */
  left: (
    behaviour: FieldBehaviour,
    value: string,
  ): { readonly ok: true; readonly value: string } | ({ readonly ok: false } & FieldRefusal) => {
    const { check, range } = behaviour;
    let held = value;
    if (check && value.trim() !== '') {
      switch (check.kind) {
        case 'number': {
          const number = leftNumber(value, check.sepStyle);
          if (number === null) return { ok: false, reason: 'format', message: 'Enter a number.' };
          held = number;
          break;
        }
        case 'date':
        case 'time':
          if (!readDate(check.format, value))
            return {
              ok: false,
              reason: 'format',
              message: dateMessage(check.format, check.kind === 'time'),
            };
          break;
        case 'special':
          if (!leftSpecial(value, check.psf))
            return {
              ok: false,
              reason: 'format',
              message: `Enter a value like ${maskExample(specialMask(check.psf)!)}.`,
            };
          break;
        default:
          if (!leftMask(value, check.mask))
            return {
              ok: false,
              reason: 'format',
              message: `Enter a value like ${maskExample(check.mask)}.`,
            };
      }
    }
    const number = range && held.trim() !== '' ? makeNumber(held) : null;
    if (
      range &&
      number !== null &&
      ((range.least !== null && number < range.least) ||
        (range.most !== null && number > range.most))
    )
      return { ok: false, reason: 'validate', message: rangeMessage(range) };
    return { ok: true, value: held };
  },

  /** Whether the field's format is a date alone, which the browser's date picker may fill. */
  plainDate: (behaviour: FieldBehaviour): string | null => {
    const { format, check } = behaviour;
    const named =
      format?.kind === 'date' ? format.format : check?.kind === 'date' ? check.format : null;
    return named && isPlainDate(named) ? named : null;
  },
} as const;
