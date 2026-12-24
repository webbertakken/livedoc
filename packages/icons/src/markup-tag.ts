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

// A template's own strings are one frozen list per place in the code, so each is read once.
const quotesByTemplate = new WeakMap<TemplateStringsArray, (Quote | null)[]>();

/** Builds SVG or HTML from a template, each value in an attribute kept inside its quotes. */
export function markup(strings: TemplateStringsArray, ...values: (string | number)[]): string {
  let quotes = quotesByTemplate.get(strings);
  if (!quotes) {
    quotes = quotesAround(strings);
    quotesByTemplate.set(strings, quotes);
  }
  let out = strings[0]!;
  for (let i = 0; i < values.length; i += 1) {
    const quote = quotes[i];
    out += (quote ? attributeValue(values[i], quote) : builtMarkup(values[i])) + strings[i + 1]!;
  }
  return out;
}
