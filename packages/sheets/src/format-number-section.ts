// A format code's number section drawn as Google Sheets draws it (docs/specs/029-sheets/formatting.md "Number
// formats"): its placeholders filled by position, the literals between them kept where they stand, `0` drawing a
// digit, `?` a space and `#` nothing where the number has none; a comma between integer placeholders groups thousands
// and one after them scales by a thousand; `%` multiplies by a hundred once; `E+` draws a mantissa and exponent; and a
// `/` between placeholders draws a fraction, after a whole number or alone.
import type { Tok } from './format-codes';

type Ph = '0' | '#' | '?';

/** What a placeholder draws where the number has no digit for it. */
const EMPTY: Record<Ph, string> = { '0': '0', '?': ' ', '#': '' };

// A non-negative number to `digits` decimals, rounding half away as ROUND does: worked at 15 significant digits
// first, so 1.005 (stored as 1.00499…) draws 1.01 as the Number format and ROUND give it, not 1.00.
function decimalFixed(x: number, digits: number): string {
  const scaled = x * 10 ** digits;
  if (!(scaled < 1e15)) return x.toFixed(digits);
  return (Math.round(Number(scaled.toPrecision(15))) / 10 ** digits).toFixed(digits);
}

const textOf = (t: Tok) => (t.k === 'lit' ? t.v : t.k === 'pct' ? '%' : t.k === 'comma' ? ',' : '');

/**
 * Integer placeholders filled right to left with `digits` (empty for none), the first taking what is left; literals
 * between them drawn where they stand. A grouping run draws its digits grouped by thousands.
 */
function fillInteger(toks: readonly Tok[], digits: string, grouped: boolean): string {
  const phs = toks.filter((t): t is Extract<Tok, { k: 'ph' }> => t.k === 'ph');
  if (grouped) {
    // The run as one: its digits padded to the placeholders' least (`0` and `?`), then grouped.
    // The run as one: its digits padded to its placeholders (`0` a zero, `?` a space), grouped by thousands across
    // the whole run; a group mark among the spaces is a space too.
    let padded = digits;
    for (let i = phs.length - 1 - digits.length; i >= 0; i--) padded = EMPTY[phs[i]!.v] + padded;
    let out = '';
    for (let i = 0; i < padded.length; i++) {
      const left = padded.length - i;
      out += padded[i];
      if (left > 1 && (left - 1) % 3 === 0) out += padded[i] === ' ' ? ' ' : ',';
    }
    return out;
  }
  let left = digits;
  const firstPh = toks.findIndex((t) => t.k === 'ph');
  const out: string[] = [];
  for (let i = toks.length - 1; i >= 0; i--) {
    const t = toks[i]!;
    if (t.k !== 'ph') {
      out.push(textOf(t));
      continue;
    }
    if (i === firstPh) {
      out.push(left.length ? left : EMPTY[t.v]);
      left = '';
    } else if (left.length) {
      out.push(left.slice(-1));
      left = left.slice(0, -1);
    } else out.push(EMPTY[t.v]);
  }
  return out.reverse().join('');
}

/** Decimal placeholders filled left to right with `digits`; a placeholder past the last digit as it draws none. */
function fillDecimals(toks: readonly Tok[], digits: string): string {
  let i = 0;
  return toks
    .map((t) => {
      if (t.k !== 'ph') return textOf(t);
      const d = digits[i++];
      return d !== undefined ? d : EMPTY[t.v];
    })
    .join('');
}

/** The fraction nearest `x` (0 ≤ x < 1) whose denominator is `fixed`, or at most `maxDen`; ties take the smaller. */
function nearestFraction(
  x: number,
  maxDen: number,
  fixed: number | null,
): { num: number; den: number } {
  if (fixed !== null) return { num: Math.round(x * fixed), den: fixed };
  let best = { num: Math.round(x), den: 1 };
  let error = Math.abs(x - best.num);
  for (let den = 2; den <= maxDen && error > 0; den++) {
    const num = Math.round(x * den);
    const e = Math.abs(x - num / den);
    if (e < error - 1e-12) {
      best = { num, den };
      error = e;
    }
  }
  return best;
}

/** The parts of a fraction section: integer, the literals after it, numerator, the slash's run, denominator. */
type FractionParts = {
  integer: Tok[];
  between: Tok[];
  numerator: Tok[];
  slash: Tok[];
  denominator: Tok[];
  fixed: number | null;
  after: Tok[];
  before: Tok[];
};

// A `/` literal with a placeholder run before it and placeholders or digits after it.
function fractionParts(toks: readonly Tok[]): FractionParts | null {
  const slashAt = toks.findIndex((t) => t.k === 'lit' && t.v === '/');
  if (slashAt < 0) return null;
  // The numerator: the placeholder run nearest before the slash, literals only between them.
  let numEnd = slashAt - 1;
  while (numEnd >= 0 && toks[numEnd]!.k === 'lit') numEnd--;
  if (numEnd < 0 || toks[numEnd]!.k !== 'ph') return null;
  let numStart = numEnd;
  while (numStart > 0 && toks[numStart - 1]!.k === 'ph') numStart--;
  // The denominator: placeholders, or digits written as they are, after the slash's literals.
  let denStart = slashAt + 1;
  while (
    denStart < toks.length &&
    toks[denStart]!.k === 'lit' &&
    !/^\d$/.test(textOf(toks[denStart]!))
  )
    denStart++;
  let denEnd = denStart;
  const isPh = toks[denStart]?.k === 'ph';
  while (
    denEnd < toks.length &&
    (isPh
      ? toks[denEnd]!.k === 'ph'
      : toks[denEnd]!.k === 'lit' && /^\d$/.test(textOf(toks[denEnd]!)))
  )
    denEnd++;
  if (denEnd === denStart) return null;
  const firstPh = toks.findIndex((t) => t.k === 'ph');
  const intToks = toks.slice(firstPh, numStart);
  let intEnd = intToks.length;
  while (intEnd > 0 && intToks[intEnd - 1]!.k !== 'ph') intEnd--;
  const denominator = toks.slice(denStart, denEnd);
  return {
    before: toks.slice(0, firstPh),
    integer: intToks.slice(0, intEnd),
    between: intToks.slice(intEnd),
    numerator: toks.slice(numStart, numEnd + 1),
    slash: toks.slice(numEnd + 1, denStart),
    denominator: isPh ? denominator : [],
    fixed: isPh ? null : Number(denominator.map(textOf).join('')),
    after: toks.slice(denEnd),
  };
}

/** A denominator: its zeros pad on the left, its spaces on the right. */
function fillDenominator(toks: readonly Tok[], den: number): string {
  const digits = String(den);
  const phs = toks.filter((t): t is Extract<Tok, { k: 'ph' }> => t.k === 'ph');
  const zeros = phs.filter((p) => p.v === '0').length;
  const spaces = phs.filter((p) => p.v === '?').length;
  const padded = digits.padStart(Math.min(phs.length, Math.max(digits.length, zeros + 0)), '0');
  return padded + ' '.repeat(Math.max(0, Math.min(spaces, phs.length - padded.length)));
}

function formatFraction(n: number, p: FractionParts): string {
  const lead = p.before.map(textOf).join('');
  const tail = p.after.map(textOf).join('');
  const maxDen = 10 ** p.denominator.length - 1;
  if (p.integer.length === 0) {
    // An improper fraction: the whole value over the denominator.
    const whole = Math.floor(n);
    const f = nearestFraction(n - whole, maxDen, p.fixed);
    const num = whole * f.den + f.num;
    const numText = fillInteger(p.numerator, String(num), false);
    const shown = num === 0 ? numText.replace(/^\s*$/, '0') : numText;
    const den =
      p.fixed !== null ? String(p.fixed) : fillDenominator(p.denominator, num === 0 ? 1 : f.den);
    return `${lead}${shown}${p.slash.map(textOf).join('')}${den}${tail}`;
  }
  let whole = Math.floor(n);
  let f = nearestFraction(n - whole, maxDen, p.fixed);
  if (f.num === f.den) {
    whole += 1;
    f = { num: 0, den: f.den };
  }
  const units = p.integer.filter((t): t is Extract<Tok, { k: 'ph' }> => t.k === 'ph').at(-1)!.v;
  if (f.num === 0) {
    // A whole number: no fraction, its units placeholder drawing a zero as `0` unless it is `?`.
    const digits = whole === 0 ? (units === '?' ? '' : '0') : String(whole);
    return `${lead}${fillInteger(p.integer, digits, false)}${tail}`;
  }
  const integer = fillInteger(p.integer, whole === 0 ? '' : String(whole), false);
  // Between the whole number and the fraction: kept after a whole, else as its units placeholder draws nothing.
  const between = p.between.map(textOf).join('');
  const gap =
    whole > 0 || units === '0' ? between : units === '?' ? ' '.repeat(between.length) : '';
  const den = p.fixed !== null ? String(p.fixed) : fillDenominator(p.denominator, f.den);
  return `${lead}${integer}${gap}${fillInteger(p.numerator, String(f.num), false)}${p.slash
    .map(textOf)
    .join('')}${den}${tail}`;
}

export function formatNumberSection(n: number, toks: Tok[]): string {
  const fraction = fractionParts(toks);
  if (fraction) return formatFraction(n, fraction);
  // `%` multiplies by a hundred, once however many it holds.
  let value = toks.some((t) => t.k === 'pct') ? n * 100 : n;
  const firstPh = toks.findIndex((t) => t.k === 'ph');
  if (firstPh < 0) return toks.map(textOf).join('');
  const dotAt = toks.findIndex((t) => t.k === 'dot');
  const expAt = toks.findIndex((t) => t.k === 'exp');
  const expTok = expAt >= 0 ? (toks[expAt] as Extract<Tok, { k: 'exp' }>) : null;
  // The integer's run: from the first placeholder to the decimal point (or exponent, or last placeholder).
  let lastPh = -1;
  toks.forEach((t, i) => t.k === 'ph' && (lastPh = i));
  const intEnd = dotAt >= 0 ? dotAt : expAt >= 0 ? expAt : lastPh + 1;
  const intRun = toks.slice(firstPh, intEnd);
  let intLastPh = -1;
  intRun.forEach((t, i) => t.k === 'ph' && (intLastPh = i));
  const grouped = intRun.some((t, i) => t.k === 'comma' && i < intLastPh);
  // Commas straight after the integer's last placeholder, before the decimal point, scale by a thousand each; with
  // none there, those straight after the last placeholder do (`0.0,,` in millions). Commas after the last
  // placeholder draw nothing; the integer's others group, and a comma before every placeholder is drawn as it stands.
  const scaleCommas = new Set<number>();
  if (dotAt >= 0)
    for (let i = intLastPh + firstPh + 1; i < dotAt && toks[i]!.k === 'comma'; i++)
      scaleCommas.add(i);
  const beforeDot = scaleCommas.size;
  for (let i = lastPh + 1; i < toks.length && toks[i]!.k === 'comma'; i++) scaleCommas.add(i);
  value /= 1000 ** (beforeDot || scaleCommas.size);
  const integerToks = intRun.slice(0, intLastPh + 1).filter((t) => !(grouped && t.k === 'comma'));
  const decToks = dotAt >= 0 ? toks.slice(dotAt + 1, expAt >= 0 ? expAt : lastPh + 1) : [];
  const decPhs = decToks.filter((t) => t.k === 'ph').length;
  const head = toks.slice(0, firstPh).map(textOf).join('');
  const rest = (from: number) =>
    toks
      .slice(from)
      .filter((_, i) => !scaleCommas.has(from + i))
      .map(textOf)
      .join('');

  if (expTok) {
    let exp = value === 0 ? 0 : Math.floor(Math.log10(Math.abs(value)));
    let mant = value / 10 ** exp;
    if (Number(Math.abs(mant).toFixed(decPhs)) >= 10) {
      mant /= 10;
      exp += 1;
    }
    const [i, d = ''] = Math.abs(mant).toFixed(decPhs).split('.');
    const expText = String(Math.abs(exp)).padStart(expTok.digits, '0');
    const sign = exp < 0 ? '-' : expTok.sign === '+' ? '+' : '';
    const decimals = dotAt >= 0 ? `.${fillDecimals(decToks, d)}` : '';
    return `${head}${fillInteger(integerToks, i!, grouped)}${decimals}E${sign}${expText}${rest(expAt + 1)}`;
  }
  const [intDigits, decDigits = ''] = decimalFixed(Math.abs(value), decPhs).split('.');
  // Trailing zeros of the decimals are drawn by their placeholders as no digit.
  const decimals = decDigits.replace(/0+$/, '');
  const integer = fillInteger(integerToks, intDigits === '0' ? '' : intDigits!, grouped);
  const afterInt = dotAt >= 0 ? `.${fillDecimals(decToks, decimals)}` : '';
  const middle = toks
    .slice(firstPh + intLastPh + 1, dotAt >= 0 ? dotAt : firstPh + intLastPh + 1)
    .filter((_, i) => !scaleCommas.has(firstPh + intLastPh + 1 + i))
    .map(textOf)
    .join('');
  return `${head}${integer}${middle}${afterInt}${rest(dotAt >= 0 ? (expAt >= 0 ? expAt : lastPh + 1) : intEnd)}`;
}
