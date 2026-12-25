// Rows in the reader's own text size (docs/specs/013-workspace/explorer-designs.md "Text size"): every height here is
// given for text at 16 px, and grows with the words in it when a browser is set to larger text.
const NORMAL_TEXT_PX = 16;

/** A height as it is drawn. */
export const rem = (px: number) => `${px / NORMAL_TEXT_PX}rem`;

/** How much larger than normal the reader's text is. */
export function textScale(): number {
  const root = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
  return root > 0 ? root / NORMAL_TEXT_PX : 1;
}

/** A height in px, for arithmetic on rows as they are drawn. */
export const textPx = (px: number) => px * textScale();
