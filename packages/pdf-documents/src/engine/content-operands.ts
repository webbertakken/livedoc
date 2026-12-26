// The operands of a content stream's operators read further than their names (ISO 32000-1, 7.3): the strings a text
// operator shows, and an inline dictionary with some of its entries taken out. Pure: text of one character a byte.
import { numbersIn } from './content-operations';
import { ContentScanner } from './content-scanner';

const ESCAPES: Readonly<Record<string, number>> = { n: 10, r: 13, t: 9, b: 8, f: 12 };

/** A literal string's bytes, `text` without its outer brackets. */
function literal(text: string): number[] {
  const bytes: number[] = [];
  for (let at = 0; at < text.length; at += 1) {
    if (text[at] !== '\\') {
      bytes.push(text.charCodeAt(at));
      continue;
    }
    at += 1;
    const octal = /^[0-7]{1,3}/.exec(text.slice(at, at + 3))?.[0];
    if (octal) {
      bytes.push(parseInt(octal, 8) & 0xff);
      at += octal.length - 1;
    } else if (text[at] === '\r' || text[at] === '\n') {
      if (text[at] === '\r' && text[at + 1] === '\n') at += 1;
    } else if (at < text.length) bytes.push(ESCAPES[text[at]!] ?? text.charCodeAt(at));
  }
  return bytes;
}

function hexadecimal(text: string): number[] {
  const digits = text.replace(/[^0-9A-Fa-f]/g, '');
  return Array.from({ length: Math.ceil(digits.length / 2) }, (_, at) =>
    parseInt(digits.slice(at * 2, at * 2 + 2).padEnd(2, '0'), 16),
  );
}

const bytesOf = (text: string): Uint8Array => Uint8Array.from(text, (char) => char.charCodeAt(0));

/** What a text operator shows, in order: each string's bytes, each number of an array between them. */
export function shownIn(operands: string): (readonly number[] | number)[] {
  const scanner = new ContentScanner(bytesOf(operands));
  const shown: (readonly number[] | number)[] = [];
  for (;;) {
    scanner.skipSpace();
    const from = scanner.at;
    const token = scanner.next();
    if (!token) return shown;
    if (token.kind !== 'value') continue;
    const text = operands.slice(from, scanner.at);
    if (text.startsWith('(')) shown.push(literal(text.slice(1, -1)));
    else if (text.startsWith('<')) shown.push(hexadecimal(text));
    else if (Number.isFinite(Number(text))) shown.push(Number(text));
  }
}

/** What a name may be written with as it is: a character of its own, that starts or ends no other token. */
const PLAIN_NAME = /^[^\0\t\n\f\r #()<>[\]{}/%\u0100-\uffff]*$/;
const PLAIN_CHAR = /[A-Za-z0-9_.+-]/;

/** A name as an operand, as the scanner reads it back. */
export const nameWritten = (name: string): string =>
  PLAIN_NAME.test(name)
    ? `/${name}`
    : `/${Array.from(new TextEncoder().encode(name), (byte) => {
        const char = String.fromCharCode(byte);
        return PLAIN_CHAR.test(char) ? char : `#${byte.toString(16).padStart(2, '0')}`;
      }).join('')}`;

/** Bytes as a string operand. */
export const stringWritten = (bytes: readonly number[]): string =>
  `<${bytes.map((byte) => byte.toString(16).padStart(2, '0')).join('')}>`;

/**
 * Operands with the entries `keys` of the dictionary among them taken out, each with its value; the same text where it
 * holds none.
 */
export function withoutEntries(operands: string, keys: ReadonlySet<string>): string {
  const scanner = new ContentScanner(bytesOf(operands));
  let kept = '';
  let from = 0;
  let depth = 0;
  let isKey = false;
  /** Where the entry being taken out started; null outside one. */
  let taking: number | null = null;
  const valueRead = (): void => {
    if (depth !== 1) return;
    if (taking !== null && !isKey) {
      kept += operands.slice(from, taking);
      from = scanner.at;
      taking = null;
    }
    isKey = !isKey;
  };
  for (;;) {
    scanner.skipSpace();
    const start = scanner.at;
    const token = scanner.next();
    if (!token) return kept + operands.slice(from);
    if (token.kind === 'open') {
      depth += 1;
      if (depth === 1) isKey = true;
    } else if (token.kind === 'close') {
      depth -= 1;
      valueRead();
    } else if (token.kind === 'value') {
      if (depth === 1 && isKey && token.value.kind === 'name' && keys.has(token.value.name))
        taking = start;
      valueRead();
    }
  }
}

/**
 * The `count` operands an operator takes, as readers do: the last ones where there are more, nought for each missing
 * before them; null where one is no number.
 */
export function operandsOf(operands: string, count: number): number[] | null {
  const numbers = numbersIn(operands) ?? [];
  if (numbers.length === 0 && operands.trim() !== '' && count > 0) return null;
  const missing = Array.from({ length: Math.max(count - numbers.length, 0) }, () => 0);
  return [...missing, ...numbers.slice(numbers.length - Math.min(count, numbers.length))];
}
