// What stands where a picture is expected and the tab holds too much to draw (docs/specs/006-document/
// document-snapshots.md "A drawing has an end"): an <img>, a thumbnail or a link preview cannot show an error, so it
// shows this card, which says what happened and what to do.
import type { Appearance } from '@livedoc/document';
import { markup } from '@livedoc/icons/markup-tag';
import type { Picture } from './draw-on-server';

const COLOURS = {
  light: { paper: '#f8fafc', title: '#0f172a', text: '#475569' },
  dark: { paper: '#0f172a', title: '#f8fafc', text: '#cbd5e1' },
} as const;

/** The SVG for a place that shows a picture or nothing: the drawing, or the card in its stead. */
export const svgOrNotice = (picture: Picture, appearance?: Appearance): string =>
  picture.type === 'svg' ? picture.body : tooLargeNotice(appearance);

export function tooLargeNotice(appearance: Appearance = 'light'): string {
  const { paper, title, text } = COLOURS[appearance];
  return (
    markup`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="336" viewBox="0 0 640 336">` +
    markup`<rect x="0" y="0" width="640" height="336" fill="${paper}"/>` +
    markup`<text x="320" y="156" font-family="system-ui, sans-serif" font-size="28" font-weight="600" text-anchor="middle" fill="${title}">Too much to show as a picture</text>` +
    markup`<text x="320" y="196" font-family="system-ui, sans-serif" font-size="20" text-anchor="middle" fill="${text}">Open the document to see this tab.</text>` +
    '</svg>'
  );
}
