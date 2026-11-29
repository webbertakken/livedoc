// A spreadsheet's sheet as a picture (docs/specs/029-sheets/plan-links.md "The Spreadsheet slot", D507): drawn from A1
// by the renderer a spreadsheet's previews use (@livedoc/plan-art spreadsheetSheetImage), so wherever a sheet is shown
// read-only (a Dashboard's Spreadsheet slot, its image export, a version in Version history) it looks as it does to
// agents, and nothing in it can be edited. Images over cells and pictures in cells show their alt text: another
// document's images are not served to this page. A version's changed cells are tinted and outlined in their writers'
// colours (review.md "Version history", D553). Pure.
import { renderElementsToSvg, type ShapeElement } from '@livedoc/document';
import { spreadsheetSheetImage } from '@livedoc/plan-art';
import { columnLetters, layoutIndex, splitCellKey, type Workbook } from '@livedoc/sheets';

// The room round the sheet's card, in px: the card's own edge and shadow, not the export's wide margin.
const PICTURE_PADDING = 12;

/** A changed cell drawn: its key, its writer's colour, its A1 address, and its box in the picture's px. */
export type SheetPictureMark = {
  readonly key: string;
  readonly colour: string;
  readonly address: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

/** The sheet as a whole SVG document on no paper of its own (it sits on what shows it), with the changed cells it
 *  drew in rows then columns; null when the workbook holds no such sheet. */
export function sheetPicture(
  wb: Workbook,
  sheetId: string,
  name: string,
  changes?: ReadonlyMap<string, string>,
): { svg: string; marks: SheetPictureMark[] } | null {
  const image = spreadsheetSheetImage(
    wb,
    sheetId,
    { id: sheetId, name },
    changes ? { changes } : {},
  );
  if (!image) return null;
  const svg = renderElementsToSvg(image.tab, {
    sheets: image.sheets,
    padding: PICTURE_PADDING,
    background: 'transparent',
  });
  if (!changes?.size) return { svg, marks: [] };
  const ix = layoutIndex(wb.sheet(sheetId)!.layout);
  const lines = new Map(
    image.tab.elements
      .filter((e): e is ShapeElement => e.type === 'shape' && e.id.startsWith('change-line-'))
      .map((e) => [e.id, e]),
  );
  const marks: (SheetPictureMark & { at: [number, number] })[] = [];
  for (const [key, colour] of changes) {
    const { r, c } = splitCellKey(key);
    const line = lines.get(`change-line-${r}-${c}`);
    if (!line) continue;
    const at: [number, number] = [ix.rowPos.get(r)!, ix.colPos.get(c)!];
    marks.push({
      key,
      colour,
      address: `${columnLetters(at[1])}${at[0] + 1}`,
      x: line.x + PICTURE_PADDING,
      y: line.y + PICTURE_PADDING,
      width: line.width,
      height: line.height,
      at,
    });
  }
  marks.sort((a, b) => a.at[0] - b.at[0] || a.at[1] - b.at[1]);
  return { svg, marks: marks.map(({ at: _at, ...m }) => m) };
}

/** The sheet as a whole SVG document, or null when the workbook holds no such sheet. */
export function sheetPictureSvg(wb: Workbook, sheetId: string, name: string): string | null {
  return sheetPicture(wb, sheetId, name)?.svg ?? null;
}

/** The picture as an image address: a data URL, so no script or outside fetch rides in with it. */
export function sheetPictureSrc(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
