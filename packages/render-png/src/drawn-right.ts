// Whether this renderer draws an SVG as a browser would (docs/specs/006-document/document-snapshots.md "Where the server
// leaves it to the browser"): it has one typeface, so a character that face lacks comes out as a box, and it reads PNG, JPEG and
// GIF pictures, so any other is left out. Pure text work on the renderer's own markup.

/** Text shorter than this in the picture is no longer read, so what stands for a character does not matter. */
export const LEGIBLE_PX = 5;

const TEXT_START = '<text';
const TEXT_END = '</text>';
const PICTURE_START = 'data:image/';
const PICTURES_READ = ['png', 'jpeg', 'jpg', 'gif', 'svg+xml'];
const FONT_SIZE = /\sfont-size="([\d.]+)"/g;
/** Characters that draw nothing of their own: spaces, controls, joiners and variation selectors. */
const DRAWS_NOTHING = /[\s\p{Cc}\p{Cf}\p{Variation_Selector}]/u;

/** The tallest text of a block, in the drawing's units; endless when it names no size, so it is taken as read. */
function tallest(block: string): number {
  const sizes = [...block.matchAll(FONT_SIZE)].map(([, size]) => Number(size));
  return sizes.length > 0 ? Math.max(...sizes) : Infinity;
}

/** The characters a block draws: what stands outside its tags. */
function* charactersOf(block: string): Generator<string> {
  let inTag = false;
  for (const character of block) {
    if (character === '<') inTag = true;
    else if (character === '>') inTag = false;
    else if (!inTag) yield character;
  }
}

function lacksCharacter(svg: string, scale: number, covers: (code: number) => boolean): boolean {
  let from = svg.indexOf(TEXT_START);
  while (from >= 0) {
    const end = svg.indexOf(TEXT_END, from);
    if (end < 0) return false;
    const block = svg.slice(from, end);
    if (tallest(block) * scale >= LEGIBLE_PX)
      for (const character of charactersOf(block))
        if (!covers(character.codePointAt(0)!) && !DRAWS_NOTHING.test(character)) return true;
    from = svg.indexOf(TEXT_START, end);
  }
  return false;
}

function holdsUnreadPicture(svg: string): boolean {
  let from = svg.indexOf(PICTURE_START);
  while (from >= 0) {
    const at = from + PICTURE_START.length;
    if (
      !PICTURES_READ.some(
        (type) =>
          /^[;,]/.test(svg.slice(at + type.length, at + type.length + 1)) &&
          svg.startsWith(type, at),
      )
    )
      return true;
    from = svg.indexOf(PICTURE_START, at);
  }
  return false;
}

/** Whether `svg`, drawn at `scale`, comes out as a browser draws it. `covers`: the characters the typeface holds. */
export const drawnRight = (
  svg: string,
  scale: number,
  covers: (code: number) => boolean,
): boolean => !holdsUnreadPicture(svg) && !lacksCharacter(svg, scale, covers);
