// Numbers as Acrobat's own number and percentage formats write and read them (docs/specs/035-pdf-documents/fields.md
// "Formats and calculations": `AFNumber_*`, `AFPercent_*`), never by the person's locale.

/** Separator styles 0 to 4: the thousands separator and the decimal mark. */
const SEPARATORS: readonly (readonly [string, string])[] = [
  [',', '.'],
  ['', '.'],
  ['.', ','],
  ['', ','],
  ["'", '.'],
];
/** The most decimals a format writes; Acrobat's dialog offers up to ten. */
const DECIMALS_MAX = 20;

const styleOf = (sepStyle: number): number =>
  Number.isFinite(sepStyle) ? Math.min(Math.max(Math.floor(sepStyle), 0), 4) : 0;
const decimalsOf = (nDec: number): number =>
  Number.isFinite(nDec) ? Math.min(Math.max(Math.floor(nDec), 0), DECIMALS_MAX) : 0;

/** A value as a number, as Acrobat reads one: trimmed, its first comma a decimal mark; null where it is none. */
export function makeNumber(value: string | number): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const number = parseFloat(value.trim().replace(',', '.'));
  return Number.isFinite(number) ? number : null;
}

/** A number written with `nDec` decimals in separator style `sepStyle`, its sign in front of it. */
export function writeNumber(value: number, nDec: number, sepStyle: number): string {
  const [thousands, mark] = SEPARATORS[styleOf(sepStyle)]!;
  const fixed = Math.abs(value).toFixed(decimalsOf(nDec));
  const [whole, part] = fixed.split('.') as [string, string | undefined];
  const grouped = thousands ? whole.replace(/\B(?=(\d{3})+(?!\d))/g, thousands) : whole;
  const sign = value < 0 && Number(fixed) !== 0 ? '-' : '';
  return `${sign}${grouped}${part ? `${mark}${part}` : ''}`;
}

/**
 * `AFNumber_Format`: decimals, separator style, negative style (0 minus, 1 red, 2 brackets, 3 red brackets: red is
 * not drawn), the currency symbol and whether it goes in front. A value that is no number shows empty.
 */
export function formatNumber(
  value: string,
  nDec: number,
  sepStyle: number,
  negStyle: number,
  currency: string,
  currencyFirst: boolean,
): string {
  const number = makeNumber(value);
  if (number === null) return '';
  const negative = number < 0;
  const brackets = negative && (negStyle === 2 || negStyle === 3);
  const written = writeNumber(
    negative && (brackets || currencyFirst) ? -number : number,
    nDec,
    sepStyle,
  );
  const minus = negative && !brackets && currencyFirst ? '-' : '';
  const body = currencyFirst ? `${minus}${currency}${written}` : `${written}${currency}`;
  return brackets ? `(${body})` : body;
}

/** `AFPercent_Format`: the value times a hundred, with `%` after it, or before it where asked. */
export function formatPercent(
  value: string,
  nDec: number,
  sepStyle: number,
  percentFirst = false,
): string {
  const number = makeNumber(value);
  if (number === null) return '%';
  const written = writeNumber(number * 100, nDec, sepStyle);
  return percentFirst ? `%${written}` : `${written}%`;
}

/**
 * `AFNumber_Keystroke`, `AFPercent_Keystroke` as a value is left: the value held, a comma style's decimal mark read
 * as a point; null where it is not a number in the separator style. An empty value is kept.
 */
export function leftNumber(value: string, sepStyle: number): string | null {
  const trimmed = value.trim();
  if (trimmed === '') return value;
  const comma = styleOf(sepStyle) > 1;
  const pattern = comma ? /^[+-]?(\d+(,\d*)?|,\d+)$/ : /^[+-]?(\d+(\.\d*)?|\.\d+)$/;
  if (!pattern.test(trimmed)) return null;
  return comma ? String(parseFloat(trimmed.replace(',', '.'))) : value;
}
