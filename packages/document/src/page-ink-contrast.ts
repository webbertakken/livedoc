// The colour arithmetic of re-inking a page's content (docs/specs/034-text-documents/migration.md "Pages mode removed"
// "Re-inking"): the least change to a colour, keeping its hue, that reaches a contrast against
// every tone it may sit on. Pure.
import { hexToRgb, rgbToHex } from './colour-math';

/** Whether a stored colour is one re-inking can measure and move: a `#rrggbb` hex. Anything else
 *  (transparent, a CSS name, an 8-digit hex with alpha) is left as it is. */
export function isOpaqueHex(color: string | undefined): color is string {
  return typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color);
}

/** Two `#rrggbb` colours mixed channel by channel, `t` of the way from `a` to `b` (as a CSS
 *  gradient interpolates them). */
export function mixHex(a: string, b: string, t: number): string {
  const x = hexToRgb(a);
  const y = hexToRgb(b);
  if (!x || !y) return a;
  return rgbToHex({
    r: x.r + (y.r - x.r) * t,
    g: x.g + (y.g - x.g) * t,
    b: x.b + (y.b - x.b) * t,
  });
}
