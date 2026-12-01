// A sheet's print settings in XLSX (docs/specs/029-sheets/standard-mapping.md "Print settings in the file", D597):
// `pageSetup`, `sheetPr/pageSetUpPr@fitToPage`, `pageMargins`, `printOptions`, `headerFooter`'s odd header and
// footer, and the custom page breaks (`rowBreaks`, `colBreaks`, D598). An element saying more than the model holds
// stays kept, LiveDoc's attributes written over it.
import {
  attributeOf,
  childElement,
  childElements,
  type XmlElement,
} from '@livedoc/office-packages';
import { escapeXmlAttribute, escapeXmlText } from '@livedoc/office-packages';
import { bandWithin, fitOfPages, marginsOfInches, scaleOfPercent } from '../print/print-nearest';
import {
  defaultPaper,
  PRINT_MARGINS_IN,
  resolvePrint,
  type PaperSize,
  type PrintBand,
} from '../print/print-settings';
import type { OwnChild } from './xlsx-kept-write';
import type { FilePrint } from './workbook-file';

/** Excel's `paperSize` of each paper the view offers (ECMA-376 Part 1, 18.3.1.63). */
export const XLSX_PAPER_CODES: Readonly<Record<PaperSize, number>> = {
  letter: 1,
  tabloid: 3,
  legal: 5,
  statement: 6,
  executive: 7,
  a3: 8,
  a4: 9,
  a5: 11,
  folio: 14,
  b4: 33,
  b5: 34,
};
const PAPER_OF_CODE = new Map(
  Object.entries(XLSX_PAPER_CODES).map(([paper, code]) => [code, paper as PaperSize]),
);

/** The most characters Excel takes in a header's or footer's codes. */
export const XLSX_HEADER_MAX_CHARS = 255;
/** A `brk`'s `max` across the whole sheet: Excel's last column for a row's, its last row for a column's. */
export const XLSX_BREAK_MAX = { rowBreaks: 16383, colBreaks: 1048575 } as const;
/** The header's and footer's distance from the page's edge LiveDoc writes, in inches (Excel's own). */
export const XLSX_HEADER_MARGIN_IN = 0.3;

// Each element's attributes the model holds: one saying any other stays kept (`pageMargins`' `header` and `footer`
// are held only at LiveDoc's own distance).
export const XLSX_PRINT_HELD: Readonly<Record<string, ReadonlySet<string>>> = {
  pageSetup: new Set([
    'paperSize',
    'orientation',
    'scale',
    'fitToWidth',
    'fitToHeight',
    'pageOrder',
    'cellComments',
  ]),
  pageMargins: new Set(['left', 'right', 'top', 'bottom', 'header', 'footer']),
  printOptions: new Set(['gridLines', 'gridLinesSet', 'horizontalCentered', 'verticalCentered']),
};

const yes = (v: string | undefined) => v === '1' || v === 'true';
const number = (v: string | undefined, or: number) => {
  const n = v === undefined ? NaN : Number(v);
  return Number.isFinite(n) ? n : or;
};

// Whether every attribute of `element` is one the model holds, at a value it holds.
function allHeld(element: XmlElement): boolean {
  const held = XLSX_PRINT_HELD[element.local]!;
  return element.attributes.every((a) => {
    if (a.uri !== '' || !held.has(a.local)) return false;
    if (element.local === 'pageMargins' && (a.local === 'header' || a.local === 'footer'))
      return number(a.value, NaN) === XLSX_HEADER_MARGIN_IN;
    if (element.local === 'printOptions' && a.local === 'gridLinesSet') return yes(a.value);
    return true;
  });
}

// The fields of a header's or footer's codes.
const FIELD_OF_CODE: Readonly<Record<string, string>> = {
  P: '{page}',
  N: '{pages}',
  F: '{title}',
  A: '{sheet}',
  D: '{date}',
  T: '{time}',
};

/** A header's or footer's codes as its three places' words; null when they say more (a font, a picture, ...). */
export function bandOfXlsxCodes(codes: string): PrintBand | null {
  const out = { l: '', c: '', r: '' };
  let place: 'l' | 'c' | 'r' = 'c';
  for (let i = 0; i < codes.length; i++) {
    const ch = codes[i]!;
    if (ch !== '&') {
      out[place] += ch;
      continue;
    }
    const code = codes[++i];
    if (code === '&') out[place] += '&';
    else if (code === 'L' || code === 'C' || code === 'R')
      place = code.toLowerCase() as 'l' | 'c' | 'r';
    else if (code !== undefined && FIELD_OF_CODE[code]) {
      // `&P+1` counts from another page: more than the model holds.
      if (code === 'P' && /^[+-]\d/.test(codes.slice(i + 1, i + 3))) return null;
      out[place] += FIELD_OF_CODE[code];
    } else return null;
  }
  return {
    ...(out.l ? { l: out.l } : {}),
    ...(out.c ? { c: out.c } : {}),
    ...(out.r ? { r: out.r } : {}),
  };
}

// A place's words as codes: `&` doubled, each field its code.
const codesOfWords = (words: string) =>
  words
    .replace(/&/g, '&&')
    .replace(/\{(page|pages|title|sheet|date|time)\}/g, (_, field: string) => {
      const code = Object.entries(FIELD_OF_CODE).find(([, f]) => f === `{${field}}`)![0];
      return `&${code}`;
    });

/** A band's codes within Excel's bound: places dropped from the right end until they fit. */
export function xlsxCodesOfBand(band: PrintBand): { codes: string; nearest: boolean } {
  const places = (['l', 'c', 'r'] as const).flatMap((place) =>
    band[place] ? [`&${place.toUpperCase()}${codesOfWords(band[place])}`] : [],
  );
  let nearest = false;
  while (places.join('').length > XLSX_HEADER_MAX_CHARS) {
    places.pop();
    nearest = true;
  }
  return { codes: places.join(''), nearest };
}

// A `headerFooter` the model holds: odd pages alone, plain codes, scaled and aligned as Excel's default.
function headerFooterRead(
  element: XmlElement,
  ns: string,
): { head: PrintBand; foot: PrintBand } | null {
  for (const a of element.attributes) {
    if (a.uri !== '') return null;
    if ((a.local === 'differentOddEven' || a.local === 'differentFirst') && yes(a.value))
      return null;
    if ((a.local === 'scaleWithDoc' || a.local === 'alignWithMargins') && !yes(a.value))
      return null;
  }
  const text = (local: string) => {
    const e = childElement(element, ns, local);
    return e ? e.children.filter((c): c is string => typeof c === 'string').join('') : '';
  };
  if (
    childElements(element).some(
      (c) => c.uri !== ns || (c.local !== 'oddHeader' && c.local !== 'oddFooter'),
    )
  )
    return null;
  const head = bandOfXlsxCodes(text('oddHeader'));
  const foot = bandOfXlsxCodes(text('oddFooter'));
  return head && foot ? { head, foot } : null;
}

// The custom breaks of `rowBreaks` or `colBreaks`: each `brk` marked manual, by the line a page starts at; one over
// part of the sheet reads as a whole one, an automatic one is the suite's own reckoning.
function breaksRead(element: XmlElement | undefined, ns: string): number[] {
  if (!element) return [];
  const at = new Set<number>();
  for (const brk of childElements(element)) {
    if (brk.uri !== ns || brk.local !== 'brk' || !yes(attributeOf(brk, '', 'man'))) continue;
    const id = Number(attributeOf(brk, '', 'id'));
    if (Number.isInteger(id) && id > 0) at.add(id);
  }
  return [...at].sort((a, b) => a - b);
}

export type XlsxPrintRead = {
  readonly print: FilePrint;
  /** The elements read whole, so not kept. */
  readonly read: readonly XmlElement[];
  /** Whether anything was read as the nearest the model holds (`print_nearest`). */
  readonly nearest: boolean;
};

/** A worksheet's print settings, as the standard means what it says and leaves out (D597). */
export function readXlsxPrint(root: XmlElement, ns: string, locale: string): XlsxPrintRead {
  const read: XmlElement[] = [];
  let nearest = false;
  const take = <T>(n: { value: T; nearest: boolean }) => {
    nearest ||= n.nearest;
    return n.value;
  };
  const element = (local: string) => {
    const e = childElement(root, ns, local);
    if (e && XLSX_PRINT_HELD[local] && allHeld(e)) read.push(e);
    return e;
  };
  const setup = element('pageSetup');
  const margins = element('pageMargins');
  const options = element('printOptions');
  const sheetPr = childElement(root, ns, 'sheetPr');
  const fitToPage = yes(
    sheetPr &&
      childElement(sheetPr, ns, 'pageSetUpPr')?.attributes.find((a) => a.local === 'fitToPage')
        ?.value,
  );
  const at = (local: string) => (setup ? attributeOf(setup, '', local) : undefined);

  // Show Notes (D599): Excel's notes as shown on the cells print as LiveDoc's at the end.
  const comments = at('cellComments');
  if (comments === 'asDisplayed') nearest = true;
  const code = at('paperSize');
  const paper = code === undefined ? undefined : PAPER_OF_CODE.get(Number(code));
  // Excel's 0 is no paper of the file's own, the printer's.
  if (code !== undefined && code !== '0' && !paper) nearest = true;
  const scale = fitToPage
    ? take(fitOfPages(number(at('fitToWidth'), 1), number(at('fitToHeight'), 1)))
    : take(scaleOfPercent(number(at('scale'), 100)));
  const inches = (side: string, normal: number) =>
    number(margins && attributeOf(margins, '', side), normal);
  const normal = PRINT_MARGINS_IN.normal;
  const margin = take(
    marginsOfInches({
      t: inches('top', normal.t),
      r: inches('right', normal.r),
      b: inches('bottom', normal.b),
      l: inches('left', normal.l),
    }),
  );
  const option = (local: string) => yes(options && attributeOf(options, '', local));

  const rowBreaks = childElement(root, ns, 'rowBreaks');
  const colBreaks = childElement(root, ns, 'colBreaks');
  for (const e of [rowBreaks, colBreaks]) if (e) read.push(e);
  const breaks = { rows: breaksRead(rowBreaks, ns), cols: breaksRead(colBreaks, ns) };
  const hf = childElement(root, ns, 'headerFooter');
  const bands = hf ? headerFooterRead(hf, ns) : { head: {}, foot: {} };
  if (hf && bands) read.push(hf);
  const resolved = resolvePrint(undefined, locale);
  return {
    print: {
      ...resolved,
      paper: paper ?? defaultPaper(locale),
      ...(paper ? {} : { paperDefault: true as const }),
      landscape: at('orientation') === 'landscape',
      scale,
      margins: margin,
      grid: option('gridLines'),
      order: at('pageOrder') === 'overThenDown' ? 'over' : 'down',
      align: {
        h: option('horizontalCentered') ? 'c' : 'l',
        v: option('verticalCentered') ? 'm' : 't',
      },
      head: take(bandWithin(bands?.head ?? {})),
      foot: take(bandWithin(bands?.foot ?? {})),
      notes: comments === 'atEnd' || comments === 'asDisplayed',
      ...(breaks.rows.length || breaks.cols.length ? { breaks } : {}),
    },
    read,
    nearest,
  };
}

const attrs = (pairs: readonly (readonly [string, string | number | null])[]) =>
  pairs
    .flatMap(([name, v]) => (v === null ? [] : [` ${name}="${escapeXmlAttribute(String(v))}"`]))
    .join('');

export type XlsxPrintOwn = {
  /** LiveDoc's own `printOptions`, `pageMargins`, `pageSetup` and `headerFooter`. */
  readonly own: readonly OwnChild[];
  /** Its `sheetPr/pageSetUpPr`, by prefix, for a fit; null for none. */
  readonly pageSetUpPr: ((prefix: string) => string) | null;
  /** Whether anything was written as the nearest XLSX holds (`print_nearest`). */
  readonly nearest: boolean;
};

// A sheet's custom breaks one way, as Excel writes them; none when it has none.
function breaksOwn(local: 'rowBreaks' | 'colBreaks', at: readonly number[]): OwnChild[] {
  if (at.length === 0) return [];
  const brks = [...at]
    .sort((a, b) => a - b)
    .map((id) => `<brk id="${id}" max="${XLSX_BREAK_MAX[local]}" man="1"/>`)
    .join('');
  const n = at.length;
  return [
    { name: local, xml: `<${local} count="${n}" manualBreakCount="${n}">${brks}</${local}>` },
  ];
}

/** A sheet's print settings as a worksheet's children. */
export function xlsxPrintOwn(print: FilePrint): XlsxPrintOwn {
  const inches =
    typeof print.margins === 'string' ? PRINT_MARGINS_IN[print.margins] : print.margins;
  const fit = typeof print.scale === 'string' && print.scale !== 'normal';
  const [wide, tall] =
    print.scale === 'width' ? [1, 0] : print.scale === 'height' ? [0, 1] : [1, 1];
  const options = attrs([
    ['gridLines', print.grid ? 1 : null],
    ['horizontalCentered', print.align.h === 'c' ? 1 : null],
    ['verticalCentered', print.align.v === 'm' ? 1 : null],
  ]);
  const head = xlsxCodesOfBand(print.head);
  const foot = xlsxCodesOfBand(print.foot);
  const own: OwnChild[] = [
    {
      name: 'printOptions',
      xml: `<printOptions${options}/>`,
      defaults: {
        gridLines: '0',
        horizontalCentered: '0',
        verticalCentered: '0',
        gridLinesSet: '1',
      },
    },
    {
      name: 'pageMargins',
      // The model holds no header distance: a kept one stays.
      keptWins: ['header', 'footer'],
      xml: `<pageMargins${attrs([
        ['left', inches.l],
        ['right', inches.r],
        ['top', inches.t],
        ['bottom', inches.b],
        ['header', XLSX_HEADER_MARGIN_IN],
        ['footer', XLSX_HEADER_MARGIN_IN],
      ])}/>`,
    },
    {
      name: 'pageSetup',
      // A paper of the file's LiveDoc does not offer stays; fit pages count only with a fit.
      keptWins: [
        ...(print.paperDefault ? ['paperSize'] : []),
        ...(fit ? [] : ['fitToWidth', 'fitToHeight']),
      ],
      defaults: { scale: '100', pageOrder: 'downThenOver', cellComments: 'none' },
      xml: `<pageSetup${attrs([
        ['paperSize', XLSX_PAPER_CODES[print.paper]],
        ['scale', typeof print.scale === 'object' ? print.scale.percent : null],
        ['fitToWidth', fit ? wide : null],
        ['fitToHeight', fit ? tall : null],
        ['pageOrder', print.order === 'over' ? 'overThenDown' : null],
        ['cellComments', print.notes ? 'atEnd' : null],
        ['orientation', print.landscape ? 'landscape' : 'portrait'],
      ])}/>`,
    },
    ...(head.codes || foot.codes
      ? [
          {
            name: 'headerFooter',
            xml:
              '<headerFooter>' +
              (head.codes ? `<oddHeader>${escapeXmlText(head.codes)}</oddHeader>` : '') +
              (foot.codes ? `<oddFooter>${escapeXmlText(foot.codes)}</oddFooter>` : '') +
              '</headerFooter>',
          },
        ]
      : []),
    ...breaksOwn('rowBreaks', print.breaks?.rows ?? []),
    ...breaksOwn('colBreaks', print.breaks?.cols ?? []),
  ];
  return {
    own,
    pageSetUpPr: fit ? (p) => `<${p}pageSetUpPr fitToPage="1"/>` : null,
    nearest: print.align.h === 'r' || print.align.v === 'b' || head.nearest || foot.nearest,
  };
}

// Whether two attribute values say the same: booleans as `1`/`true` and `0`/`false`, numbers by value.
function sameValue(a: string, b: string): boolean {
  const flag = (v: string) => (v === 'true' ? '1' : v === 'false' ? '0' : v);
  if (flag(a) === flag(b)) return true;
  return a.trim() !== '' && b.trim() !== '' && Number(a) === Number(b);
}

/**
 * A kept print element (`pageSetup`, `pageMargins`, `printOptions`) with LiveDoc's own attributes written over it: a
 * held attribute takes LiveDoc's value (or its default) where it sat, as the file wrote it when they say the same;
 * one of `keptWins` stays as the file had it, or absent; the rest kept, LiveDoc's others after them. A file read and
 * written again so comes back the same.
 */
export function xlsxPrintMerged(kept: string, own: OwnChild): string {
  const name = /^<([\w.:-]+)/.exec(kept)![1]!;
  const held = XLSX_PRINT_HELD[name.replace(/^.*:/, '')]!;
  const attributesOf = (tag: string) =>
    [...tag.matchAll(/\s([\w.:-]+)="([^"]*)"/g)].map((m) => [m[1]!, m[2]!] as const);
  const ownAttributes = new Map(attributesOf(/^<[^>]*>/.exec(own.xml)![0]));
  const wins = new Set(own.keptWins ?? []);
  for (const attribute of wins) ownAttributes.delete(attribute);
  const out: string[] = [];
  for (const [attribute, value] of attributesOf(/^<[^>]*>/.exec(kept)![0])) {
    const ownValue = ownAttributes.get(attribute) ?? own.defaults?.[attribute];
    ownAttributes.delete(attribute);
    if (!held.has(attribute) || wins.has(attribute)) out.push(` ${attribute}="${value}"`);
    else if (ownValue !== undefined)
      out.push(` ${attribute}="${sameValue(value, ownValue) ? value : ownValue}"`);
  }
  for (const [attribute, value] of ownAttributes) out.push(` ${attribute}="${value}"`);
  return `<${name}${out.join('')}/>`;
}
