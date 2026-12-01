// A workbook written as ODF (docs/specs/029-sheets/standard-mapping.md "What the model holds, and where each format
// keeps it"): `office:spreadsheet` with a `table:table` per sheet, each cell its value type and value, its formula in
// OpenFormula beside its cached value. One cell a line, attributes in a fixed order, so the same workbook gives the
// same bytes and a changed value is a one-line diff ("The flat form").
import { odfHref, type FileLink } from './file-links';
import { threadFingerprint, threadLines, threadRecordJson, type FileThread } from './file-threads';
import { LIVEDOC_SPREADSHEET_NS } from './validation-standard';
import { keptPilotNames, odsDataPilots, withDataPilots } from './ods-pivots';
import {
  escapeXmlAttribute,
  escapeXmlText,
  ODF_MEDIA_TYPES,
  ODF_NS,
  ODF_VERSION,
  writeOdfPackage,
  XML_DECLARATION,
  type XmlBindings,
} from '@livedoc/office-packages';
import { declarations, OdsKeptWriter } from './ods-kept-write';
import type { OdsPageStyles } from './ods-print';
import { OdsStyles } from './ods-styles';
import { odsFormatRulesXml } from './ods-format-rules';
import {
  odsValidationsOut,
  ruleAt,
  ruledRuns,
  rowRules,
  withValidations,
  type OdsValidationsOut,
  type RowRules,
} from './ods-validation';
import { odsDefaultCellStyles } from './ods-cell-style';
import { themedFormat, themeOf, type SpreadsheetTheme } from '../themes/spreadsheet-theme';
import { OdsAxisOut } from './ods-lines';
import { OdsChartObjects } from './ods-charts';
import { picturesUnwritten } from './file-pictures';
import { OdsPictures } from './ods-pictures';
import { namesToWrite, odsNameXml, withOdsNames } from './file-names';
import {
  odsDatabaseRanges,
  odsFormulaOf,
  odsTableRecordAttributes,
  withDatabaseRanges,
} from './ods-tables';
import { odsFilterRecordAttributes } from './ods-filters';
import {
  isOpenAt,
  odsProtectionAttributes,
  openRanges,
  openRuns,
  openRunsAt,
} from './ods-protection';
import type { FreeRun } from './file-protections';
import { standardProtectionOf } from './file-protections';
import type {
  FileCell,
  FileLoss,
  FileSheet,
  FileValue,
  FileWritten,
  WorkbookFile,
} from './workbook-file';

/** The generator every file LiveDoc writes names (office-packages.md "Metadata"). */
export const ODS_GENERATOR = 'LiveDoc';

type Prefix = keyof typeof ODF_NS;

// Each root declares only the namespaces its entry uses (office-packages.md "Writing a package").
const CONTENT_NAMESPACES: readonly Prefix[] = [
  'office',
  'style',
  'number',
  'fo',
  'table',
  'text',
  'of',
];
const META_NAMESPACES: readonly Prefix[] = ['office', 'meta', 'dc'];
const STYLES_NAMESPACES: readonly Prefix[] = ['office', 'style', 'fo', 'text'];
const SETTINGS_NAMESPACES: readonly Prefix[] = ['office'];
const FLAT_NAMESPACES: readonly Prefix[] = [
  'office',
  'meta',
  'dc',
  'style',
  'number',
  'fo',
  'table',
  'text',
  'of',
];

// What writing a sheet carries along: its name and index, the losses so far, the cell styles named, the kept content.
type Out = {
  sheet: string;
  index: number;
  losses: FileLoss[];
  styles: OdsStyles;
  kept: OdsKeptWriter;
  // The workbook's theme: a theme colour written as the colour it is (standard-mapping.md "The theme in the file").
  theme: SpreadsheetTheme;
  // Where its charts' objects go (standard-mapping.md "Charts in the file").
  charts: OdsChartObjects;
  // Where its pictures' bytes go (standard-mapping.md "Pictures in the file").
  pictures: OdsPictures;
  // The sheet's chart and picture frames by the cell each is anchored in (`r,c`).
  frames?: ReadonlyMap<string, string>;
  // The sheet's comment threads by their top-left cell (`r,c`), the first begun where two share one.
  threads?: ReadonlyMap<string, FileThread>;
  // Every sheet's validation rules' rectangles and names, by sheet (standard-mapping.md "Validation in the file").
  validations: OdsValidationsOut['cells'];
};

// A cell's style, its number format's and its look's, its open variant in a protected sheet's exception (D350); a
// format ODF cannot say is named, the cell written without it.
function styleAttribute(cell: FileCell, out: Out, open: boolean): string[] {
  if (cell.format === undefined && !cell.style && !open) return [];
  const { name, unwritten } = out.styles.cellStyle(
    cell.format,
    themedFormat(cell.style, out.theme),
    open,
  );
  if (unwritten) out.losses.push({ k: 'format_unwritten', sheet: out.sheet, r: cell.r, c: cell.c });
  return name ? [`table:style-name="${name}"`] : [];
}

function namespaces(prefixes: readonly Prefix[]): string {
  return prefixes.map((p) => `xmlns:${p}="${ODF_NS[p]}"`).join(' ');
}

const bindings = (prefixes: readonly Prefix[]) =>
  Object.fromEntries(prefixes.map((p) => [p, ODF_NS[p]])) as Record<string, string>;

function valueAttributes(value: FileValue): string {
  switch (value.k) {
    case 'n':
      return `office:value-type="float" office:value="${value.v}"`;
    case 'b':
      return `office:value-type="boolean" office:boolean-value="${value.v}"`;
    case 's':
      return 'office:value-type="string"';
    // ODF has no error value: a formula's error is cached as the text it shows.
    case 'e':
      return 'office:value-type="string"';
  }
}

function shownText(value: FileValue): string {
  switch (value.k) {
    case 'n':
      return String(value.v);
    case 'b':
      return value.v ? 'TRUE' : 'FALSE';
    case 's':
    case 'e':
      return value.v;
  }
}

// A linked cell's text, each line a paragraph wholly its link, as LibreOffice writes one (standard-mapping.md "Links
// in the file", D642).
function linkedParagraph(text: string, link: FileLink): string {
  const href = escapeXmlAttribute('href' in link ? link.href : odfHref(link));
  return text
    .split('\n')
    .map(
      (line) =>
        `<text:p><text:a xlink:type="simple" xlink:href="${href}">${escapeXmlText(line)}</text:a></text:p>`,
    )
    .join('');
}

// One text:p per line, as ODF holds a cell's lines.
function paragraphs(text: string): string {
  return text
    .split('\n')
    .map((line) => `<text:p>${escapeXmlText(line)}</text:p>`)
    .join('');
}

const VALIDATION_NAME = /\s(?:[\w.-]+:)?content-validation-name="[^"]*"/;
const ruleAttribute = (name: string | undefined) =>
  name === undefined ? '' : ` table:content-validation-name="${escapeXmlAttribute(name)}"`;

function cellXml(cell: FileCell, out: Out, rule: string | undefined, isOpen: boolean): string {
  const formula = odsFormulaOf(cell);
  if (cell.formula !== undefined && formula === null)
    out.losses.push({ k: 'formula_unwritten', sheet: out.sheet, r: cell.r, c: cell.c });
  const attrs = [
    ...styleAttribute(cell, out, isOpen),
    ...(formula ? [`table:formula="${escapeXmlAttribute(formula)}"`] : []),
    ...(formula && cell.spans
      ? [
          `table:number-matrix-columns-spanned="${cell.spans.cols}" table:number-matrix-rows-spanned="${cell.spans.rows}"`,
        ]
      : []),
    ...(cell.value ? [valueAttributes(cell.value)] : []),
  ];
  // Kept content stays on its cell: its attributes, and its children before and after the paragraphs.
  const kept = out.kept.cell(out.index, cell.r, cell.c);
  const shown = cell.value ? shownText(cell.value) : null;
  // A cell's kept marked paragraphs (a link, a span) while its text reads the same; else its own (D376).
  const body =
    shown === null
      ? ''
      : cell.link && shown !== ''
        ? linkedParagraph(shown, cell.link)
        : kept?.text?.reads === shown
          ? kept.text.xml()
          : paragraphs(shown);
  // LiveDoc's rule over a cell names it, in place of a kept one's.
  const keptAttributes = kept?.attributes ?? '';
  const ruled = rule === undefined ? keptAttributes : keptAttributes.replace(VALIDATION_NAME, '');
  const open = `<table:table-cell${attrs.map((a) => ` ${a}`).join('')}${ruleAttribute(rule)}${ruled}>`;
  // Its note first, hidden, a paragraph a line (standard-mapping.md "Notes in the file"); a thread's conversation in
  // its place, the note in the thread's record (D659, "Comments in the file").
  const thread = out.threads?.get(`${cell.r},${cell.c}`);
  const note = thread
    ? threadAnnotation(thread, cell.note)
    : cell.note
      ? `<office:annotation office:display="false">${paragraphs(cell.note)}</office:annotation>`
      : '';
  const frames = out.frames?.get(`${cell.r},${cell.c}`) ?? '';
  return `${open}${note}${kept?.before ?? ''}${frames}${body}${kept?.after ?? ''}</table:table-cell>`;
}

// A thread's annotation (standard-mapping.md "Comments in the file", D659): its first author and time, its conversation
// as paragraphs, and LiveDoc's record beside them with the fingerprint of that text.
function threadAnnotation(thread: FileThread, note: string | undefined): string {
  const first = thread.comments[0]!;
  const lines = threadLines(thread);
  const record = threadRecordJson(thread, note);
  return (
    `<office:annotation office:display="false" xmlns:dc="${ODF_NS.dc}" xmlns:livedoc="${LIVEDOC_SPREADSHEET_NS}" livedoc:thread="${escapeXmlAttribute(record)}" livedoc:thread-fingerprint="${threadFingerprint(lines)}">` +
    `<dc:creator>${escapeXmlText(first.author)}</dc:creator><dc:date>${new Date(first.at).toISOString().replace(/Z$/, '')}</dc:date>` +
    lines.map((line) => `<text:p>${escapeXmlText(line)}</text:p>`).join('') +
    '</office:annotation>'
  );
}

const repeated = (axis: 'columns' | 'rows', n: number) =>
  n > 1 ? ` table:number-${axis}-repeated="${n}"` : '';

// Empty cells from column `from` to `to` (exclusive), split where the validation rules or the open runs over them
// change; an open run names the open style (D350).
function emptyCells(
  rules: RowRules,
  opens: readonly FreeRun[],
  from: number,
  to: number,
  out: Out,
): string[] {
  return openRuns(ruledRuns(rules, from, to), opens, from).map(({ n, name, open }) => {
    const style = open
      ? ` table:style-name="${out.styles.cellStyle(undefined, undefined, true).name}"`
      : '';
    return `<table:table-cell${repeated('columns', n)}${style}${ruleAttribute(name)}/>`;
  });
}

function rowXml(
  cells: readonly FileCell[],
  cols: number,
  out: Out,
  attrs: string,
  rules: RowRules,
  opens: readonly FreeRun[],
): string[] {
  const lines = [`<table:table-row${attrs}>`];
  let at = 0;
  for (const cell of cells) {
    if (cell.c > at) lines.push(...emptyCells(rules, opens, at, cell.c, out));
    lines.push(cellXml(cell, out, ruleAt(rules, cell.c), isOpenAt(opens, cell.c)));
    at = cell.c + 1;
  }
  if (cols > at) lines.push(...emptyCells(rules, opens, at, cols, out));
  lines.push('</table:table-row>');
  return lines;
}

function emptyRows(
  n: number,
  cols: number,
  attrs: string,
  rules: RowRules,
  opens: readonly FreeRun[],
  out: Out,
): string {
  return `<table:table-row${attrs}${repeated('rows', n)}>${emptyCells(rules, opens, 0, cols, out).join('')}</table:table-row>`;
}

// Where runs of lines start: 0, each line with something of its own and the one after it, and the end.
function runStarts(count: number, breaks: Iterable<number>): number[] {
  const at = new Set([0, count]);
  for (const p of breaks) if (p >= 0 && p <= count) at.add(p);
  return [...at].sort((a, b) => a - b);
}

// The columns, each run with its style and visibility, in their groups.
function columnsXml(cols: number, axis: OdsAxisOut): string[] {
  const starts = runStarts(cols, axis.breaks());
  const runs = starts.slice(0, -1).map((from, i) => ({
    from,
    xml: [
      `<table:table-column${axis.at(from).attrs}${repeated('columns', starts[i + 1]! - from)}/>`,
    ],
  }));
  return axis.nest(runs, 'table-column-group');
}

function tableXml(sheet: FileSheet, index: number, out: Omit<Out, 'sheet' | 'index'>): string[] {
  const { kept } = out;
  const before = kept.table('table-before', index);
  const frames = chartFrames(before, sheet, out);
  const threads = new Map<string, FileThread>();
  for (const t of sheet.threads ?? [])
    if (!threads.has(`${t.r1},${t.c1}`)) threads.set(`${t.r1},${t.c1}`, t);
  const sheetOut: Out = { ...out, sheet: sheet.name, index, frames, threads };
  // A cell keeping content, or a chart, is written, empty or not, so what it holds stays on it.
  const held = new Set(sheet.cells.map((c) => `${c.r},${c.c}`));
  const anchors = [...frames.keys(), ...threads.keys()].map((at) => {
    const [r, c] = at.split(',').map(Number);
    return { r: r!, c: c! };
  });
  const keptCells = [...kept.cellsOf(index), ...anchors].filter((p) => {
    const at = `${p.r},${p.c}`;
    if (held.has(at)) return false;
    held.add(at);
    return true;
  });
  const rows = new Map<number, FileCell[]>();
  for (const cell of [...sheet.cells, ...keptCells]) {
    const row = rows.get(cell.r);
    if (row) row.push(cell);
    else rows.set(cell.r, [cell]);
  }
  // Reduced, not spread: a sheet's cells are past what a call's arguments hold.
  let cols = Math.max(1, sheet.cols);
  for (const row of rows.values()) for (const cell of row) cols = Math.max(cols, cell.c + 1);
  let rowCount = Math.max(1, sheet.rows);
  for (const r of rows.keys()) rowCount = Math.max(rowCount, r + 1);
  const lineStyle = out.styles.lineStyle.bind(out.styles);
  // Its custom page breaks on its lines' styles (standard-mapping.md "Print settings in the file", D598).
  const pageBreaks = sheet.print?.breaks;
  const rowAxis = new OdsAxisOut(sheet.lines?.r, 'table-row', lineStyle, pageBreaks?.rows);
  const colAxis = new OdsAxisOut(sheet.lines?.c, 'table-column', lineStyle, pageBreaks?.cols);
  // A row with cells is a run of its own; rows between are runs of empty rows, split where their attributes change.
  // Each validation rule's first row and the row after its last start runs too, so a run's rows share their rules.
  const ruled = out.validations[index] ?? [];
  // The cells a protected sheet leaves open, written with open styles (standard-mapping.md "Protection in the file").
  const open = openRanges(sheet.protections);
  const starts = runStarts(rowCount, [
    ...rowAxis.breaks(),
    ...[...rows.keys()].flatMap((r) => [r, r + 1]),
    ...ruled.flatMap((x) => [x.range.r1, x.range.r2 + 1]),
    ...open.flatMap((g) => [g.r1, g.r2 + 1]),
  ]);
  const runs = starts.slice(0, -1).map((from, i) => {
    const { attrs } = rowAxis.at(from);
    const cells = rows.get(from);
    const rules = rowRules(ruled, from);
    const opens = openRunsAt(open, from);
    const xml = cells
      ? rowXml(
          cells.sort((a, b) => a.c - b.c),
          cols,
          sheetOut,
          attrs,
          rules,
          opens,
        )
      : [emptyRows(starts[i + 1]! - from, cols, attrs, rules, opens, sheetOut)];
    return { from, xml };
  });
  const guarded = odsProtectionAttributes(sheet.protections);
  // Its tables' record beside its protections' (standard-mapping.md "Tables in the file").
  const tabled = odsTableRecordAttributes(sheet, guarded !== '');
  // Its filter's record (standard-mapping.md "Filters in the file").
  const filtered = odsFilterRecordAttributes(sheet, guarded !== '' || tabled !== '');
  return [
    `<table:table table:name="${escapeXmlAttribute(sheet.name)}"${tableStyleAttribute(sheet, out.styles, out.losses)}${guarded}${tabled}${filtered}${kept.tableAttributes(index, standardProtectionOf(sheet.protections) !== undefined)}>`,
    ...before,
    ...columnsXml(cols, colAxis),
    ...rowAxis.nest(runs, 'table-row-group'),
    ...withFormatRules(
      kept.table('table-after', index),
      odsFormatRulesXml(sheet.formatRules, sheet.name, (s) => out.styles.conditionalStyle(s)),
    ),
    '</table:table>',
  ];
}

// A table's chart and picture frames, each in the cell it is anchored in (D280), a cell's pictures after its charts;
// none beside the shapes it kept, the sheet named (D261, D626).
function chartFrames(
  before: readonly string[],
  sheet: FileSheet,
  out: Omit<Out, 'sheet' | 'index'>,
): Map<string, string> {
  const inCells = sheet.cells.filter((cell) => cell.picture);
  if (!sheet.charts?.length && !sheet.pictures?.length && !inCells.length) return new Map();
  if (before.some((xml) => /^<[\w.-]+:shapes\b/.test(xml))) {
    if (sheet.charts?.length) out.losses.push({ k: 'charts_unwritten', sheet: sheet.name });
    picturesUnwritten(
      { name: sheet.name, pictures: [...(sheet.pictures ?? []), ...inCells] },
      out.losses,
    );
    return new Map();
  }
  const frames = sheet.charts?.length
    ? out.charts.frames(sheet.name, sheet.charts)
    : new Map<string, string>();
  for (const [at, xml] of out.pictures.frames(sheet, sheet.charts?.length ?? 0))
    frames.set(at, (frames.get(at) ?? '') + xml);
  // Its cells' pictures after the pictures over them (D634).
  const z0 = (sheet.charts?.length ?? 0) + (sheet.pictures?.length ?? 0);
  for (const [at, xml] of out.pictures.cellFrames(sheet, z0))
    frames.set(at, (frames.get(at) ?? '') + xml);
  return frames;
}

// A table's format rules after its kept ones, in the kept `calcext:conditional-formats` or one of their own (D215).
function withFormatRules(after: string[], own: string[]): string[] {
  if (own.length === 0) return after;
  const at = after.findIndex((xml) => /^<[\w.-]+:conditional-formats\b/.test(xml));
  if (at < 0)
    return [...after, `<calcext:conditional-formats>${own.join('')}</calcext:conditional-formats>`];
  const holder = after[at]!.replace(/^<([\w.-]+:conditional-formats)([^>]*?)\/>$/, '<$1$2></$1>');
  const close = holder.lastIndexOf('</');
  return after.with(at, holder.slice(0, close) + own.join('') + holder.slice(close));
}

// A table's style, when its tab has a look (standard-mapping.md "Sheet name, hidden, tab colour") or it prints with a
// master page ("Print settings in the file").
function tableStyleAttribute(sheet: FileSheet, styles: OdsStyles, losses: FileLoss[]): string {
  const master = sheet.print ? styles.pages.master(sheet.print) : null;
  if (master?.nearest) losses.push({ k: 'print_nearest', sheet: sheet.name });
  const name = styles.tableStyle(sheet, master?.name ?? null);
  return name ? ` table:style-name="${name}"` : '';
}

// How the file's formulas compare and match: as Google's do, text ignoring case, criteria with `*` and `?` over the
// whole cell, no regular expressions (formulas.md "Functions"), so another suite works them out to the same values.
const CALCULATION_SETTINGS =
  '<table:calculation-settings table:case-sensitive="false" ' +
  'table:search-criteria-must-apply-to-whole-cell="true" table:use-regular-expressions="false" ' +
  'table:use-wildcards="true"/>';

// LiveDoc's common styles: its default cell style (standard-mapping.md "Cell styles in the file", D204), then the
// named styles kept format rules name and its own rules' conditional styles ("Format rules in the file").
const commonStyles = (font: string, more: readonly string[]) => [
  '<office:styles>',
  ...odsDefaultCellStyles(font),
  ...more,
  '</office:styles>',
];

// The body, after the scripts kept and the automatic styles its cells and its kept content name (D93); a flat file's
// common styles between them, as a package keeps them in `styles.xml`.
function bodyXml(
  file: WorkbookFile,
  losses: FileLoss[],
  kept: OdsKeptWriter,
  common: XmlBindings,
  flat: boolean,
): {
  body: string[];
  common: string[];
  pages: OdsPageStyles;
  charts: OdsChartObjects;
  pictures: OdsPictures;
} {
  const styles = new OdsStyles();
  const keptCommon = kept.commonStyles(common);
  styles.reserve(
    new Set(keptCommon.flatMap((xml) => /style:display-name="([^"]*)"/.exec(xml)?.[1] ?? [])),
  );
  const charts = new OdsChartObjects(flat, kept.partNames(), kept, losses);
  const pictures = new OdsPictures(
    flat,
    new Set(kept.entries().map((e) => e.name)),
    file.pictureBytes,
    losses,
  );
  const theme = themeOf(file.theme);
  const keptAfter = kept.spreadsheetBefore('after');
  // LiveDoc's rules are named past the kept ones' names.
  const keptRules = keptAfter.join('');
  const validations = odsValidationsOut(file, (name) => keptRules.includes(`"${name}"`));
  const tables = file.sheets.flatMap((sheet, i) =>
    tableXml(sheet, i, {
      losses,
      styles,
      kept,
      theme,
      charts,
      pictures,
      validations: validations.cells,
    }),
  );
  const commonXml = commonStyles(theme.font, [...keptCommon, ...styles.conditionalStyles()]);
  // OpenFormula has no LAMBDA, so an ODF file holds no named functions (standard-mapping.md "Named functions in the file").
  for (const fn of file.functions ?? []) losses.push({ k: 'function_unwritten', name: fn.name });
  const body = [
    ...kept.workbook('scripts'),
    ...(flat ? commonXml : []),
    ...styles.automaticStyles(
      [...kept.workbook('styles'), ...(flat ? styles.pages.layouts() : [])],
      file.sheets.some((s) => s.cells.some((c) => c.note !== undefined)),
    ),
    // A flat file's master pages, after its automatic styles (standard-mapping.md "Print settings in the file").
    ...(flat ? styles.pages.masterStyles() : []),
    '<office:body>',
    '<office:spreadsheet>',
    ...kept.spreadsheetBefore('before'),
    CALCULATION_SETTINGS,
    ...withValidations(keptAfter, validations.elements),
    ...tables,
    ...pilotsAfterTables(file, namesAfterTables(file, kept, losses)),
    '</office:spreadsheet>',
    '</office:body>',
  ];
  return { body, common: commonXml, pages: styles.pages, charts, pictures };
}

// The kept content after the tables, the named ranges in its one `table:named-expressions` after the kept names; a
// kept name a named range takes is dropped, counted (standard-mapping.md "Named ranges in the file", D344).
function namesAfterTables(file: WorkbookFile, kept: OdsKeptWriter, losses: FileLoss[]): string[] {
  const titles = file.sheets.map((s) => s.name);
  const names = namesToWrite(file.names, false, losses);
  const out = withOdsNames(
    kept.workbook('spreadsheet-after'),
    names.map((name) => odsNameXml(name, titles)),
    new Set(names.map((n) => n.name.toUpperCase())),
  );
  if (out.dropped > 0) losses.push({ k: 'kept_dropped', count: out.dropped });
  // The tables as database ranges, after the names (standard-mapping.md "Tables in the file").
  return withDatabaseRanges(out.xml, odsDatabaseRanges(file));
}

// The kept content after the tables with the workbook's pivot tables in its one `table:data-pilot-tables`
// (standard-mapping.md "Pivot tables in the file").
function pilotsAfterTables(file: WorkbookFile, after: readonly string[]): string[] {
  return withDataPilots(after, odsDataPilots(file.sheets, keptPilotNames(after)));
}

// The namespaces a root declares: `calcext` too when a sheet has format rules, a drawing's and a chart's when one has
// charts or pictures, over its cells or in them; a link's when a cell has a link ("Links in the file").
const withRules = (file: WorkbookFile, prefixes: readonly Prefix[]): readonly Prefix[] => {
  const drawn = file.sheets.some(
    (s) => s.charts?.length || s.pictures?.length || s.cells.some((c) => c.picture),
  );
  const linked = !drawn && file.sheets.some((s) => s.cells.some((c) => c.link));
  return [
    ...prefixes,
    ...(file.sheets.some((s) => s.formatRules?.length) ? (['calcext'] as const) : []),
    ...(drawn
      ? (['draw', 'svg', 'xlink', 'chart'] as const).filter((p) => !prefixes.includes(p))
      : []),
    ...(linked && !prefixes.includes('xlink') ? (['xlink'] as const) : []),
  ];
};

function metaXml(title: string): string[] {
  return [
    '<office:meta>',
    `<meta:generator>${ODS_GENERATOR}</meta:generator>`,
    `<dc:title>${escapeXmlText(title)}</dc:title>`,
    '</office:meta>',
  ];
}

/** The workbook as an ODF flat file (`.fods`): one `office:document`, every part inline. */
export function writeFlatOds(file: WorkbookFile, title: string): FileWritten<string> {
  const losses: FileLoss[] = [];
  const prefixes = withRules(file, FLAT_NAMESPACES);
  const own = bindings(prefixes);
  const kept = new OdsKeptWriter(file.kept, own);
  const { body } = bodyXml(file, losses, kept, own, true);
  const data = [
    XML_DECLARATION,
    `<office:document ${namespaces(prefixes)}${kept.rootDeclarations(own, true)} office:version="${ODF_VERSION}" office:mimetype="${ODF_MEDIA_TYPES.spreadsheet}">`,
    ...metaXml(title),
    ...kept.settings({ ...kept.settingsNs, ...own }),
    ...body,
    '</office:document>',
    '',
  ].join('\n');
  // A flat file holds no package entries: a kept picture or object still reached is left out, and named (D111).
  const left = kept.entries().filter((entry) => !entry.name.endsWith('/')).length;
  if (left > 0) losses.push({ k: 'parts_left', count: left });
  return { data, losses };
}

/** The workbook as an ODF package (`.ods`): `content.xml` and `meta.xml` in the shared package. */
export function writeOds(file: WorkbookFile, title: string): FileWritten<Uint8Array<ArrayBuffer>> {
  const losses: FileLoss[] = [];
  const xml = (lines: string[]) =>
    new TextEncoder().encode([XML_DECLARATION, ...lines, ''].join('\n'));
  const root = (name: string, prefixes: readonly Prefix[], inner: string[], more = '') => [
    `<office:${name} ${namespaces(prefixes)}${more} office:version="${ODF_VERSION}">`,
    ...inner,
    `</office:${name}>`,
  ];
  const prefixes = withRules(file, CONTENT_NAMESPACES);
  const own = bindings(prefixes);
  const kept = new OdsKeptWriter(file.kept, own);
  const { body, common, pages, charts, pictures } = bodyXml(
    file,
    losses,
    kept,
    bindings(STYLES_NAMESPACES),
    false,
  );
  const settingsOwn = bindings(SETTINGS_NAMESPACES);
  const settings = kept.settings({ ...kept.settingsNs, ...settingsOwn });
  const data = writeOdfPackage(ODF_MEDIA_TYPES.spreadsheet, [
    {
      name: 'content.xml',
      mediaType: 'text/xml',
      data: xml(root('document-content', prefixes, body, kept.rootDeclarations(own))),
    },
    {
      name: 'styles.xml',
      mediaType: 'text/xml',
      data: xml(
        root('document-styles', STYLES_NAMESPACES, [
          ...common,
          ...(pages.layouts().length
            ? ['<office:automatic-styles>', ...pages.layouts(), '</office:automatic-styles>']
            : []),
          ...pages.masterStyles(),
        ]),
      ),
    },
    {
      name: 'meta.xml',
      mediaType: 'text/xml',
      data: xml(root('document-meta', META_NAMESPACES, metaXml(title))),
    },
    ...(settings.length > 0
      ? [
          {
            name: 'settings.xml',
            mediaType: 'text/xml',
            data: xml(
              root(
                'document-settings',
                SETTINGS_NAMESPACES,
                settings,
                declarations(kept.settingsNs, settingsOwn),
              ),
            ),
          },
        ]
      : []),
    ...kept.entries(),
    ...charts.entries,
    ...pictures.entries,
  ]);
  return { data, losses };
}
