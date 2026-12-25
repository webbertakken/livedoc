// The tag every SVG and HTML template with an attribute in it is written with (docs/specs/006-document/
// document-structure.md "Markup is written escaped"): markup`<line stroke-width="${width}"/>`. A value inside an
// attribute can never end it, whatever type it turns out to hold; a value between tags is markup already built, so
// its text goes through `xmlEscape` where it is built. The lint rule `livedoc/no-untagged-markup` holds every
// template to it.
import { xmlEscape } from './xml';

// What would end the value, open an element or read as another character, by the quote the value stands in. An escape
// already there is no plain ampersand, so text `xmlEscape` was given first is not escaped twice.
const UNSAFE = {
  '"': { any: /[<>"]|&(?!#?\w+;)/, each: /[<>"]|&(?!#?\w+;)/g },
  "'": { any: /[<>']|&(?!#?\w+;)/, each: /[<>']|&(?!#?\w+;)/g },
} as const;
type Quote = keyof typeof UNSAFE;

// A number as it prints, text escaped. Anything else is no attribute value: a list or an object from a malformed
// document writes nothing.
function attributeValue(value: unknown, quote: Quote): string {
  if (typeof value === 'number') return `${value}`;
  if (typeof value !== 'string') return '';
  const { any, each } = UNSAFE[quote];
  return any.test(value) ? value.replace(each, xmlEscape) : value;
}

const builtMarkup = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? `${value}` : '';

/** The quote each value of a template stands in, by the text around it; null for one outside any attribute. */
function quotesAround(strings: readonly string[]): (Quote | null)[] {
  let quote: Quote | null = null;
  return strings.slice(0, -1).map((text) => {
    let at = 0;
    for (;;) {
      if (quote) {
        const end = text.indexOf(quote, at);
        if (end === -1) return quote;
        at = end + 1;
      }
      const open = /=(["'])/g;
      open.lastIndex = at;
      quote = (open.exec(text)?.[1] as Quote | undefined) ?? null;
      if (!quote) return null;
      at = open.lastIndex;
    }
  });
}

// A template's own strings are one frozen list per place in the code, so each is read once: the quote each value
// stands in, and how much the template writes by itself.
const templates = new WeakMap<TemplateStringsArray, { quotes: (Quote | null)[]; size: number }>();

/** Thrown where markup would grow past what `markupWithin` allows it. */
export class MarkupTooLargeError extends Error {
  override name = 'MarkupTooLargeError';
}

// How many characters may still be written, while someone counts. One count at a time: building markup never waits,
// so nothing else can run in between.
let left: number | null = null;

/** Runs `write` and stops it, by throwing, once its templates have written more than `most` characters. Counted is
 *  what each template adds, its own text and its attributes, never the markup it holds, so nothing counts twice.
 *  Inside another count, the outer one holds. */
export function markupWithin<T>(most: number, write: () => T): T {
  if (left !== null) return write();
  left = most;
  try {
    return write();
  } finally {
    left = null;
  }
}

/** Builds SVG or HTML from a template, each value in an attribute kept inside its quotes. */
export function markup(strings: TemplateStringsArray, ...values: (string | number)[]): string {
  let template = templates.get(strings);
  if (!template) {
    template = {
      quotes: quotesAround(strings),
      size: strings.reduce((size, text) => size + text.length, 0),
    };
    templates.set(strings, template);
  }
  let written = template.size;
  let out = strings[0]!;
  for (let i = 0; i < values.length; i += 1) {
    const quote = template.quotes[i];
    const value = quote ? attributeValue(values[i], quote) : builtMarkup(values[i]);
    if (quote) written += value.length;
    out += value + strings[i + 1]!;
  }
  if (left !== null && (left -= written) < 0) throw new MarkupTooLargeError();
  return out;
}
