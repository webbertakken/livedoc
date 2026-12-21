// A page's text as Compare reads it, its headers and footers left out where asked (docs/specs/035-pdf-documents/
// document-tools.md "Options"): what the file marks as an artifact, and on a page it does not tag every line lying
// wholly within PDF_COMPARE_MARGIN_PT of the page's top or bottom. What is left out becomes spaces, so every place
// in the text stays where the page's boxes say it is.
import { PDF_COMPARE_MARGIN_PT } from './limits';
import { PageText } from './page-text';

const isBreak = (unit: string): boolean => unit === '\r' || unit === '\n';

/** Whether a line (units `from` to `to`) lies wholly in the top or bottom band of a page `height` points tall. */
function inMargin(page: PageText, from: number, to: number, height: number, band: number): boolean {
  let drawn = false;
  for (let at = from; at < to; at += 1) {
    const box = PageText.boxAt(page, at);
    if (!box || (box.left === box.right && box.bottom === box.top)) continue;
    drawn = true;
    if (box.bottom < height - band && box.top > band) return false;
  }
  return drawn;
}

/** The page's text, its headers and footers spaced out when `ignore`; as it is otherwise. */
export function comparedText(
  page: PageText,
  height: number,
  ignore: boolean,
  band = PDF_COMPARE_MARGIN_PT,
): string {
  if (!ignore) return page.text;
  if (page.marked) {
    const marked = page.marked;
    return page.text.replace(/[^\r\n]/gu, (unit, at: number) =>
      marked[at] === PageText.ARTIFACT ? ' '.repeat(unit.length) : unit,
    );
  }
  let start = 0;
  const lines: string[] = [];
  for (let at = 0; at <= page.text.length; at += 1) {
    if (at < page.text.length && !isBreak(page.text[at]!)) continue;
    const line = page.text.slice(start, at);
    lines.push(inMargin(page, start, at, height, band) ? ' '.repeat(line.length) : line);
    if (at < page.text.length) lines.push(page.text[at]!);
    start = at + 1;
  }
  return lines.join('');
}
