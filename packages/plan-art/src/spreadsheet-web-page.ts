// A spreadsheet as a web page (docs/specs/029-sheets/files-and-print.md "Download", Web Page, D702): a page for each
// sheet, the sheet as a table under its name with its column letters and row numbers, its cells from A1 to the last
// filled one or the last a chart or an image covers, in lines not hidden, each as the grid draws it; its images over
// cells and charts placed over the table where they sit; and one style sheet. HTML and CSS alone: every word and
// attribute escaped, a link only by an allowed scheme, the pictures by the paths the caller gives them. Pure.
import { markup } from '@livedoc/icons/markup-tag';
import {
  planPalette,
  resolveFontStack,
  sheetSparkSvg,
  type SheetRenderModel,
} from '@livedoc/document';
import {
  colWidth,
  layoutIndex,
  renderWindow,
  rowHeights,
  sheetContentExtent,
  sheetObjectsReach,
  type Workbook,
} from '@livedoc/sheets';
import {
  sheetChartSvg,
  sheetObjectPlacer,
  sheetOverCellObjects,
  shownSpanPx,
} from './sheet-objects';

/** The most cells a web page download writes across its pages (D702). */
export const SHEET_WEB_PAGE_CELLS_MAX = 500_000;

/** Where the pages' style sheet and pictures live in the zip. */
export const WEB_PAGE_RESOURCES = 'resources';

// The column of row numbers and the row of column letters, in px, as the grid's headers.
const ROW_HEAD_W = 46;
const COL_HEAD_H = 22;
const SAFE_LINK = /^(https?:|mailto:)/i;
// A colour as the model writes one: hex or a CSS name, nothing that could close an attribute or a rule.
const SAFE_COLOUR = /^(#[0-9a-f]{3,8}|[a-z]{3,20})$/i;
// A character no file name may hold, a control character included (below a space, and DEL).
const isUnsafe = (character: string) =>
  '\\/:*?"<>|'.includes(character) || character < ' ' || character === '\x7f';
const PAPER = planPalette('light');

type Cell = SheetRenderModel['cells'][number];

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
const escape = (text: string) => text.replace(/[&<>"']/g, (c) => ESCAPES[c]!);
const colour = (value: string | undefined) =>
  value && SAFE_COLOUR.test(value) ? value : undefined;
const px = (n: number) => `${Math.round(n * 100) / 100}px`;

/** The sheets' file names, as given, each made safe and a name taken twice over (ignoring case) numbered. */
export function webPageFileNames(names: readonly string[]): string[] {
  const taken = new Set<string>();
  return names.map((name) => {
    const safe =
      Array.from(name, (character) => (isUnsafe(character) ? '_' : character))
        .join('')
        .trim() || 'Sheet';
    let out = safe;
    for (let n = 2; taken.has(out.toLowerCase()); n++) out = `${safe} (${n})`;
    taken.add(out.toLowerCase());
    return `${out}.html`;
  });
}

/** The window of a sheet a page shows, in px: A1 to its last filled cell or the last under a chart or an image. */
// The last row and column a sheet's page shows: its content's and its objects' reach; null for no sheet, none for
// an empty one.
function pageReach(wb: Workbook, sheetId: string, font: string) {
  if (!wb.sheet(sheetId)) return null;
  const extent = sheetContentExtent(wb, sheetId);
  const reach = sheetObjectsReach(wb, sheetId, font);
  if (!extent && !reach) return 'none' as const;
  return {
    lastRow: Math.max(extent?.lastRow ?? 0, reach?.lastRow ?? 0),
    lastCol: Math.max(extent?.lastCol ?? 0, reach?.lastCol ?? 0),
  };
}

/** The cells a sheet's page shows, counted from its reach without laying the page out: its shown rows by columns. */
function pageCells(wb: Workbook, sheetId: string, font: string): number {
  const reach = pageReach(wb, sheetId, font);
  if (!reach || reach === 'none') return 0;
  const { layout } = wb.sheet(sheetId)!;
  const ix = layoutIndex(layout);
  const shown = (ids: readonly string[], hidden: ReadonlySet<string>, last: number) =>
    ids.slice(0, last + 1).filter((id) => !hidden.has(id)).length;
  return (
    shown(layout.rows, ix.hiddenRows, reach.lastRow) *
    shown(layout.cols, ix.hiddenCols, reach.lastCol)
  );
}

function pageWindow(wb: Workbook, sheetId: string, font: string) {
  const reach = pageReach(wb, sheetId, font);
  if (!reach) return null;
  if (reach === 'none') return { width: 0, height: 0 };
  const { lastRow, lastCol } = reach;
  const { layout } = wb.sheet(sheetId)!;
  const ix = layoutIndex(layout);
  const heightOf = rowHeights(wb, sheetId, font);
  return {
    width: shownSpanPx(layout.cols, ix.hiddenCols, (id) => colWidth(layout, id), 0, lastCol + 1),
    height: shownSpanPx(layout.rows, ix.hiddenRows, heightOf, 0, lastRow + 1),
  };
}

function modelOf(wb: Workbook, sheetId: string, font: string): SheetRenderModel | null {
  const window = pageWindow(wb, sheetId, font);
  if (!window) return null;
  if (!window.width || !window.height)
    return { ...renderWindow(wb, sheetId, { width: 1, height: 1 }, wb.locale, font)!, cells: [] };
  return renderWindow(wb, sheetId, window, wb.locale, font) ?? null;
}

/** The gallery images the sheets' pages show, once each: images over cells, then pictures in cells. */
export function webPagePictureIds(
  wb: Workbook,
  sheetIds: readonly string[],
  font: string,
): string[] {
  const ids = new Set<string>();
  for (const sheetId of sheetIds) {
    const sheet = wb.sheet(sheetId);
    if (!sheet) continue;
    for (const image of sheetOverCellObjects(sheet.layout).images) ids.add(image.imageId);
    for (const cell of modelOf(wb, sheetId, font)?.cells ?? [])
      if (cell.picture) ids.add(cell.picture.id);
  }
  return [...ids];
}

function cellStyle(cell: Cell, model: SheetRenderModel): string {
  const out: string[] = [];
  if (cell.bold) out.push('font-weight:bold');
  if (cell.italic) out.push('font-style:italic');
  const deco = [cell.underline ? 'underline' : '', cell.strike ? 'line-through' : '']
    .filter(Boolean)
    .join(' ');
  if (deco) out.push(`text-decoration:${deco}`);
  const ink = cell.error ? '#dc2626' : colour(cell.color);
  if (ink) out.push(`color:${ink}`);
  const fill = colour(cell.fill);
  if (fill) out.push(`background-color:${fill}`);
  out.push(`text-align:${cell.align === 'l' ? 'left' : cell.align === 'c' ? 'center' : 'right'}`);
  out.push(
    `vertical-align:${cell.valign === 't' ? 'top' : cell.valign === 'm' ? 'middle' : 'bottom'}`,
  );
  const stack = cell.font ? resolveFontStack(cell.font) : undefined;
  if (stack && stack !== resolveFontStack(model.font)) out.push(`font-family:${stack}`);
  if (cell.size) out.push(`font-size:${cell.size}pt`);
  const wrap = cell.wrap ?? 'o';
  if (wrap === 'w') out.push('white-space:pre-wrap');
  else if (wrap === 'c') out.push('overflow:hidden');
  for (const [key, side] of [
    ['t', 'top'],
    ['r', 'right'],
    ['b', 'bottom'],
    ['l', 'left'],
  ] as const) {
    const line = cell.borders?.[key];
    const c = colour(line?.c);
    if (line && c) out.push(`border-${side}:${line.s === 'double' ? 3 : line.w}px ${line.s} ${c}`);
  }
  return escape(out.join(';'));
}

function cellBody(
  cell: Cell,
  box: { w: number; h: number },
  pictures: ReadonlyMap<string, string>,
): string {
  if (cell.picture) {
    const src = pictures.get(cell.picture.id);
    return src
      ? markup`<img class="picture" src="${escape(src)}" alt="${escape(cell.picture.alt ?? '')}" style="width:${px(box.w - 1)};height:${px(box.h - 1)}">`
      : '';
  }
  let body = (cell.lines && cell.lines.length > 1 ? cell.lines : [cell.text])
    .map(escape)
    .join('<br>');
  if (cell.link && SAFE_LINK.test(cell.link))
    body = markup`<a href="${escape(cell.link)}" rel="noopener noreferrer">${body}</a>`;
  if (cell.turn)
    body = markup`<span class="turned" style="transform:rotate(${-cell.turn.deg}deg)">${body}</span>`;
  if (cell.chip && cell.text) {
    const fill = colour(cell.chip.color) ?? PAPER.column;
    body = markup`<span class="chip" style="background-color:${fill}">${body}</span>`;
  }
  if (cell.spark?.length) {
    const svg = sheetSparkSvg(cell.spark, 0, 0, PAPER.focus, PAPER.muted);
    body = markup`<svg class="spark" width="${box.w}" height="${box.h}" viewBox="0 0 ${box.w} ${box.h}" aria-hidden="true">${svg}</svg>${body}`;
  }
  return body;
}

/** One sheet's page, or null for a sheet the workbook does not hold. */
function sheetPage(
  wb: Workbook,
  sheetId: string,
  font: string,
  model: SheetRenderModel,
  pictures: ReadonlyMap<string, string>,
): string {
  const sheet = wb.sheet(sheetId)!;
  const byPlace = new Map(model.cells.map((cell) => [`${cell.r},${cell.c}`, cell]));
  const covered = new Set<string>();
  for (const cell of model.cells)
    for (let r = cell.r; r < cell.r + (cell.rowSpan ?? 1); r++)
      for (let c = cell.c; c < cell.c + (cell.colSpan ?? 1); c++)
        if (r !== cell.r || c !== cell.c) covered.add(`${r},${c}`);
  const sum = (sizes: readonly number[], from: number, to: number) =>
    sizes.slice(from, to).reduce((total, size) => total + size, 0);
  const cols = model.colWidths.map((w) => markup`<col style="width:${px(w)}">`).join('');
  const letters = model.colLabels.map((label) => `<th>${escape(label)}</th>`).join('');
  const rows = model.rowHeights.map((h, r) => {
    const tds: string[] = [];
    for (let c = 0; c < model.colWidths.length; c++) {
      const at = `${r},${c}`;
      if (covered.has(at)) continue;
      const cell = byPlace.get(at);
      if (!cell) {
        tds.push('<td></td>');
        continue;
      }
      const spans = `${cell.rowSpan && cell.rowSpan > 1 ? markup` rowspan="${cell.rowSpan}"` : ''}${
        cell.colSpan && cell.colSpan > 1 ? markup` colspan="${cell.colSpan}"` : ''
      }`;
      const box = {
        w: sum(model.colWidths, c, c + (cell.colSpan ?? 1)),
        h: sum(model.rowHeights, r, r + (cell.rowSpan ?? 1)),
      };
      tds.push(
        markup`<td${spans} style="${cellStyle(cell, model)}">${cellBody(cell, box, pictures)}</td>`,
      );
    }
    return markup`<tr style="height:${px(h)}"><th>${escape(model.rowLabels[r]!)}</th>${tds.join('')}</tr>`;
  });
  const objects: string[] = [];
  const placed = sheetObjectPlacer(wb, sheetId, { font });
  const { images, charts } = sheetOverCellObjects(sheet.layout);
  const at = (x: number, y: number, w: number, h: number) =>
    `left:${px(ROW_HEAD_W + x)};top:${px(COL_HEAD_H + y)};width:${px(w)};height:${px(h)}`;
  for (const image of images) {
    const where = placed?.(image);
    const src = pictures.get(image.imageId);
    if (!where || !src) continue;
    objects.push(
      markup`<img class="object" src="${escape(src)}" alt="${escape(image.alt ?? '')}" style="${at(where.x, where.y, image.width, image.height)}">`,
    );
  }
  for (const chart of charts) {
    const where = placed?.(chart);
    if (!where) continue;
    objects.push(
      markup`<div class="object" role="img" aria-label="${escape(chart.alt ?? chart.title ?? 'Chart')}" style="${at(where.x, where.y, chart.width, chart.height)}">${sheetChartSvg(wb, sheetId, chart)}</div>`,
    );
  }
  const grid = model.hideGrid ? ' class="no-grid"' : '';
  const stack = resolveFontStack(model.font) ?? 'Arial, sans-serif';
  return [
    '<!DOCTYPE html>',
    markup`<html lang="${escape(wb.locale)}">`,
    '<head>',
    '<meta charset="utf-8">',
    `<title>${escape(sheet.title)}</title>`,
    markup`<link rel="stylesheet" href="${WEB_PAGE_RESOURCES}/sheet.css">`,
    '</head>',
    markup`<body style="font-family:${escape(stack)}">`,
    `<h1>${escape(sheet.title)}</h1>`,
    '<div class="sheet">',
    markup`<table${grid}><colgroup><col style="width:${px(ROW_HEAD_W)}">${cols}</colgroup>`,
    markup`<thead><tr style="height:${px(COL_HEAD_H)}"><th></th>${letters}</tr></thead>`,
    `<tbody>${rows.join('')}</tbody></table>`,
    ...objects,
    '</div>',
    '</body>',
    '</html>',
    '',
  ].join('\n');
}

/** The style sheet every page links. */
export const WEB_PAGE_CSS = `body { margin: 16px; color: #1f2937; background: #ffffff; }
h1 { font-size: 16px; font-weight: 600; margin: 0 0 8px; }
.sheet { position: relative; display: inline-block; }
table { border-collapse: collapse; table-layout: fixed; font-size: 10pt; }
th { background: ${PAPER.column}; color: ${PAPER.muted}; font-weight: normal; font-size: 11px; border: 1px solid #d1d5db; }
td { position: relative; padding: 0 4px; border: 1px solid #d1d5db; white-space: nowrap; overflow: visible; }
table.no-grid td { border-color: transparent; }
td a { color: #1a73e8; }
.chip { display: inline-block; padding: 1px 8px; border-radius: 999px; }
.turned { display: inline-block; }
.spark { position: absolute; left: 0; top: 0; pointer-events: none; }
.picture { display: block; object-fit: contain; }
.object { position: absolute; }
.object svg { display: block; width: 100%; height: 100%; }
`;

/** The pages, as files of the zip; or how many cells they would hold, past `SHEET_WEB_PAGE_CELLS_MAX`. */
export type SpreadsheetWebPage =
  | { readonly ok: true; readonly files: readonly { path: string; text: string }[] }
  | { readonly ok: false; readonly cells: number };

export function spreadsheetWebPage(
  wb: Workbook,
  sheetIds: readonly string[],
  opts: {
    readonly font: string;
    /** Each readable gallery image's path in the zip; one not here is left out. */
    readonly pictures: ReadonlyMap<string, string>;
  },
): SpreadsheetWebPage {
  // Counted before any page is laid out: a sheet past the limit costs its count, never its model.
  const cells = sheetIds.reduce((total, id) => total + pageCells(wb, id, opts.font), 0);
  if (cells > SHEET_WEB_PAGE_CELLS_MAX) return { ok: false, cells };
  const sheets = sheetIds.flatMap((id) => {
    const model = modelOf(wb, id, opts.font);
    return model ? [{ id, model }] : [];
  });
  const names = webPageFileNames(sheets.map(({ id }) => wb.sheet(id)!.title));
  return {
    ok: true,
    files: [
      ...sheets.map(({ id, model }, at) => ({
        path: names[at]!,
        text: sheetPage(wb, id, opts.font, model, opts.pictures),
      })),
      { path: `${WEB_PAGE_RESOURCES}/sheet.css`, text: WEB_PAGE_CSS },
    ],
  };
}
