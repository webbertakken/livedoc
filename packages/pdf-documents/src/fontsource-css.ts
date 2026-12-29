// What a Fontsource package's stylesheet (`400.css`, `700-italic.css`) says of its faces: each file and the characters
// it covers. The one list of a package's faces, so the tables made from the packages read it alike. Pure.

/** What stands between `open` and the next `close` in `text`; undefined where either is missing. */
function between(text: string, open: string, close: string): string | undefined {
  const from = text.indexOf(open);
  const to = from < 0 ? -1 : text.indexOf(close, from + open.length);
  return to < 0 ? undefined : text.slice(from + open.length, to);
}

/**
 * Each face the stylesheet declares, in its order: its file's name without the ending, and its unicode range, written
 * without spaces, since generated tables hold thousands of them. Read by plain search, in time the length of the sheet.
 */
export function fontsourceFaces(css: string): ReadonlyMap<string, string> {
  const faces = new Map<string, string>();
  for (const declared of css.split('@font-face').slice(1)) {
    const rules = between(declared, '{', '}') ?? '';
    const name = between(rules, 'url(./files/', '.woff2)');
    const range = between(rules, 'unicode-range:', ';') ?? '';
    if (name)
      faces.set(
        name,
        range
          .split(',')
          .map((part) => part.trim())
          .join(','),
      );
  }
  return faces;
}

/** A CSS unicode-range's code points, as inclusive pairs. */
export const rangesOf = (range: string): (readonly [number, number])[] =>
  range.split(',').map((part) => {
    const [first, last] = part.trim().replace(/^U\+/i, '').split('-');
    return [parseInt(first!, 16), parseInt(last ?? first!, 16)] as const;
  });

/** The last code point of Latin's own block, Basic Latin and Latin-1. */
const LATIN_BLOCK_END = 0xff;
/** The spaces of that block: the carriage return, the space and the no-break space. */
const BLOCK_SPACES: readonly number[] = [0x0d, 0x20, 0xa0];

const hex = (code: number) => code.toString(16).toUpperCase();

/**
 * A face's range as LiveDoc takes it (marks.md "Words in every script"). A package repeats Latin's block in its other
 * subsets' faces, and only `latin` answers for it, so a space or a digit after another script's letter stays Latin's.
 * Emoji keep the block but its spaces: a keycap is a digit and the marks round it, in one face.
 */
export function faceRange(subset: string, declared: string): string {
  if (subset === 'latin') return declared;
  const kept = rangesOf(declared).flatMap(([first, last]) => {
    if (first > LATIN_BLOCK_END) return [[first, last] as const];
    if (subset !== 'emoji')
      return last > LATIN_BLOCK_END ? [[LATIN_BLOCK_END + 1, last] as const] : [];
    const codes = Array.from({ length: last - first + 1 }, (_, n) => first + n);
    return codes
      .filter((code) => !BLOCK_SPACES.includes(code))
      .map((code) => [code, code] as const);
  });
  return kept
    .map(([first, last]) => (first === last ? `U+${hex(first)}` : `U+${hex(first)}-${hex(last)}`))
    .join(',');
}
