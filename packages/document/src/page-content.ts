// What sits on a page, and the page edits that touch it
// (docs/specs/034-text-documents/migration.md "Pages mode removed": duplicating a page with everything on it, and
// replacing a page's content with a layout. Plus the page's own surface, so elements with no colour
// of their own are inked for a dark page (re-inking colours of their own is page-ink.ts). Pure: tab in, tab out, one tab edit each.
import { contrastRatio, isLightColor, shade, tint } from './colour-math';
import { PAGE_INK_CONTRAST, PAGE_INK_FLOOR } from './page-ink-rules';

/** A colour that reads on `tone`: the same hue lightened on a dark tone or darkened on a light one,
 *  stepwise until it reaches AA contrast (or `floor`, where that is higher); unchanged while it
 *  already clears `floor` (3:1 by default: a colour of its own that still reads is kept). */
export function legibleOn(color: string, tone: string, floor: number = PAGE_INK_FLOOR): string {
  const ratio = contrastRatio(color, tone);
  if (Number.isNaN(ratio) || ratio >= floor) return color;
  const target = Math.max(PAGE_INK_CONTRAST, floor);
  const lighten = !isLightColor(tone);
  for (let amount = 0.2; amount <= 1.0001; amount += 0.1) {
    const next = lighten ? tint(color, amount) : shade(color, amount);
    if (contrastRatio(next, tone) >= target) return next;
  }
  return lighten ? '#ffffff' : '#0f172a';
}
