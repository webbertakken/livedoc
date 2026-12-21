// A field's script read as text, never run (docs/specs/035-pdf-documents/fields.md "Formats and calculations", F11):
// one call to a function Acrobat's own dialogs write, with literal arguments only, or the simplified field notation
// Acrobat keeps between its BVCALC and EVCALC markers. Anything else is not understood.
import { PDF_FIELD_SCRIPT_MAX_CHARS } from '../limits';

/** A literal argument: a number, a string, true or false, or a list of strings. */
export type ScriptArgument = number | string | boolean | readonly string[];

/** One call, as written: the function's name and its literal arguments. */
export type ScriptCall = { readonly name: string; readonly args: readonly ScriptArgument[] };

/** A simplified field notation expression, as parsed: numbers and field names under + - * / and brackets. */
export type Notation =
  | { readonly kind: 'number'; readonly value: number }
  | { readonly kind: 'field'; readonly name: string }
  | {
      readonly kind: 'operation';
      readonly operator: '+' | '-' | '*' | '/';
      readonly left: Notation;
      readonly right: Notation;
    }
  | { readonly kind: 'negative'; readonly of: Notation };

/** The deepest brackets of a notation read: past it the notation is not understood. */
const NOTATION_MAX_DEPTH = 32;

type Token =
  | { kind: 'name'; text: string }
  | { kind: 'number'; value: number }
  | { kind: 'string'; text: string }
  | { kind: 'mark'; text: string };

const ESCAPES: Readonly<Record<string, string>> = {
  n: '\n',
  r: '\r',
  t: '\t',
  b: '\b',
  f: '\f',
  v: '\v',
  '0': '\0',
};

/** The tokens of a call's text; null where any character is outside a call's shape. */
function tokensOf(text: string): Token[] | null {
  const tokens: Token[] = [];
  let at = 0;
  while (at < text.length) {
    const char = text[at]!;
    if (/\s/.test(char)) {
      at += 1;
    } else if (/[A-Za-z_$]/.test(char)) {
      const name = /^[A-Za-z_$][\w$]*/.exec(text.slice(at))![0];
      tokens.push({ kind: 'name', text: name });
      at += name.length;
    } else if (/[\d.]/.test(char) || (char === '-' && /[\d.]/.test(text[at + 1] ?? ''))) {
      const number = /^-?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(text.slice(at));
      if (!number) return null;
      tokens.push({ kind: 'number', value: Number(number[0]) });
      at += number[0].length;
    } else if (char === '"' || char === "'") {
      let read = '';
      let n = at + 1;
      for (; n < text.length && text[n] !== char; n += 1) {
        if (text[n] !== '\\') {
          read += text[n];
          continue;
        }
        n += 1;
        const escaped = text[n] ?? '';
        if (escaped === 'u' && /^[\da-fA-F]{4}$/.test(text.slice(n + 1, n + 5))) {
          read += String.fromCharCode(parseInt(text.slice(n + 1, n + 5), 16));
          n += 4;
        } else read += ESCAPES[escaped] ?? escaped;
      }
      if (n >= text.length) return null;
      tokens.push({ kind: 'string', text: read });
      at = n + 1;
    } else if ('(),;[]'.includes(char)) {
      tokens.push({ kind: 'mark', text: char });
      at += 1;
    } else return null;
  }
  return tokens;
}

/** Reads one argument from `tokens` at `at`: its value and where the next token is; null where it is none. */
function argumentAt(tokens: Token[], at: number): { value: ScriptArgument; next: number } | null {
  const token = tokens[at];
  if (!token) return null;
  if (token.kind === 'number') return { value: token.value, next: at + 1 };
  if (token.kind === 'string') return { value: token.text, next: at + 1 };
  if (token.kind === 'name' && (token.text === 'true' || token.text === 'false'))
    return { value: token.text === 'true', next: at + 1 };
  // A list of strings: `new Array("a", "b")` or `["a", "b"]`.
  const array =
    token.kind === 'name' && token.text === 'new' && nameAt(tokens, at + 1, 'Array')
      ? { open: '(', close: ')', from: at + 2 }
      : token.kind === 'mark' && token.text === '['
        ? { open: '[', close: ']', from: at }
        : null;
  if (!array || !markAt(tokens, array.from, array.open)) return null;
  const items: string[] = [];
  let n = array.from + 1;
  if (markAt(tokens, n, array.close)) return { value: items, next: n + 1 };
  for (;;) {
    const item = tokens[n];
    if (item?.kind !== 'string') return null;
    items.push(item.text);
    n += 1;
    if (markAt(tokens, n, array.close)) return { value: items, next: n + 1 };
    if (!markAt(tokens, n, ',')) return null;
    n += 1;
  }
}

const markAt = (tokens: Token[], at: number, text: string): boolean =>
  tokens[at]?.kind === 'mark' && (tokens[at] as { text: string }).text === text;
const nameAt = (tokens: Token[], at: number, text: string): boolean =>
  tokens[at]?.kind === 'name' && (tokens[at] as { text: string }).text === text;

/** A script that is one call with literal arguments, as the call; null where it is anything else. */
export function parseCall(script: string): ScriptCall | null {
  if (script.length > PDF_FIELD_SCRIPT_MAX_CHARS) return null;
  const tokens = tokensOf(script);
  const head = tokens?.[0];
  if (!tokens || head?.kind !== 'name' || !markAt(tokens, 1, '(')) return null;
  const args: ScriptArgument[] = [];
  let at = 2;
  if (!markAt(tokens, at, ')'))
    for (;;) {
      const read = argumentAt(tokens, at);
      if (!read) return null;
      args.push(read.value);
      at = read.next;
      if (markAt(tokens, at, ')')) break;
      if (!markAt(tokens, at, ',')) return null;
      at += 1;
    }
  at += 1;
  if (markAt(tokens, at, ';')) at += 1;
  return at === tokens.length ? { name: head.text, args } : null;
}

/**
 * The text a script keeps between Acrobat's first BVCALC and the EVCALC after it; null where it holds no such pair.
 * Found by position, never by a pattern, so a long script reads in linear time.
 */
export function notationText(script: string): string | null {
  const begin = script.indexOf('BVCALC');
  if (begin < 0) return null;
  const end = script.indexOf('EVCALC', begin + 'BVCALC'.length);
  return end < 0 ? null : script.slice(begin + 'BVCALC'.length, end);
}

/** The simplified field notation a calculation script carries, parsed; null where it carries none it understands. */
export function parseNotation(script: string): Notation | null {
  if (script.length > PDF_FIELD_SCRIPT_MAX_CHARS) return null;
  const text = notationText(script);
  if (text === null) return null;
  let at = 0;
  const space = () => {
    while (at < text.length && /\s/.test(text[at]!)) at += 1;
  };
  // A field name runs to the next operator, bracket or space; `\` takes the character after it as it is.
  const nameOrNumber = (): Notation | null => {
    space();
    let read = '';
    while (at < text.length && !/[\s+\-*/()]/.test(text[at]!)) {
      if (text[at] === '\\' && at + 1 < text.length) at += 1;
      read += text[at]!;
      at += 1;
    }
    if (read === '') return null;
    return /^(\d+\.?\d*|\.\d+)$/.test(read)
      ? { kind: 'number', value: Number(read) }
      : { kind: 'field', name: read };
  };
  const factor = (depth: number): Notation | null => {
    if (depth > NOTATION_MAX_DEPTH) return null;
    space();
    if (text[at] === '-') {
      at += 1;
      const of = factor(depth + 1);
      return of ? { kind: 'negative', of } : null;
    }
    if (text[at] === '(') {
      at += 1;
      const inner = sum(depth + 1);
      space();
      if (!inner || text[at] !== ')') return null;
      at += 1;
      return inner;
    }
    return nameOrNumber();
  };
  const chain = (
    operators: readonly ('+' | '-' | '*' | '/')[],
    next: (depth: number) => Notation | null,
    depth: number,
  ): Notation | null => {
    let left = next(depth);
    for (;;) {
      if (!left) return null;
      space();
      const operator = text[at] as '+' | '-' | '*' | '/';
      if (!operators.includes(operator)) return left;
      at += 1;
      const right = next(depth);
      if (!right) return null;
      left = { kind: 'operation', operator, left, right };
    }
  };
  const product = (depth: number) => chain(['*', '/'], factor, depth);
  const sum = (depth: number): Notation | null => chain(['+', '-'], product, depth);
  const read = sum(0);
  space();
  return read && at === text.length ? read : null;
}
