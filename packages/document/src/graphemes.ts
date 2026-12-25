// A text's characters as a reader sees them: grapheme clusters, so an emoji with its skin tone, a flag, a joined
// family emoji or a letter with a combining accent is one character and is never cut in half. Where a runtime has no
// Intl.Segmenter it falls back to code points, which still keep every emoji's surrogate pair together.

const segmenter =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : null;

// Text where every UTF-16 unit is a character of its own: no segmenter is needed.
const ONE_UNIT_EACH = /^[\x20-\x7e]*$/;

/** Where each character of a text ends, one at a time, so a text of any length is walked without being held twice. */
export function* graphemeEnds(text: string): Generator<number> {
  if (ONE_UNIT_EACH.test(text)) for (let end = 1; end <= text.length; end++) yield end;
  else if (segmenter) for (const s of segmenter.segment(text)) yield s.index + s.segment.length;
  else {
    let end = 0;
    for (const c of text) yield (end += c.length);
  }
}

export function graphemes(text: string): string[] {
  return segmenter ? Array.from(segmenter.segment(text), (s) => s.segment) : Array.from(text);
}
