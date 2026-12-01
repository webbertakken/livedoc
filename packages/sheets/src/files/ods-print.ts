// A sheet's print settings in ODF (docs/specs/029-sheets/standard-mapping.md "Print settings in the file", D597): its
// table style's master page, that page's layout (`style:page-layout-properties`) and its header's and footer's regions.
// LiveDoc writes one page layout (`pm1`, ...) and one master page (`Mpm1`, ...) per distinct setting.
import {
  attributeOf,
  childElement,
  childElements,
  escapeXmlText,
  ODF_NS,
  odfLengthToPt,
  type XmlElement,
} from '@livedoc/office-packages';
import {
  bandWithin,
  fitOfPages,
  marginsOfInches,
  paperOfPoints,
  scaleOfPercent,
} from '../print/print-nearest';
import {
  defaultPaper,
  PAPER_POINTS,
  PRINT_MARGINS_IN,
  resolvePrint,
  type PrintBand,
} from '../print/print-settings';
import type { FilePrint } from './workbook-file';

const { office: OFFICE, style: STYLE, fo: FO, text: TEXT, loext: LOEXT } = ODF_NS;

/** The master page a table without one of its own prints with. */
export const ODS_DEFAULT_MASTER = 'Default';

export type OdsPrintRead = { readonly print: FilePrint; readonly nearest: boolean };

// The fields of a header's or footer's paragraphs.
const FIELD_OF_ELEMENT: Readonly<Record<string, string>> = {
  'page-number': '{page}',
  'page-count': '{pages}',
  title: '{title}',
  'file-name': '{title}',
  'sheet-name': '{sheet}',
  date: '{date}',
  time: '{time}',
};

// A paragraph's words, its fields as LiveDoc's; another element's shown text, as the file cached it.
function wordsOf(element: XmlElement): string {
  let out = '';
  for (const child of element.children) {
    if (typeof child === 'string') out += child;
    else if (child.uri === TEXT && FIELD_OF_ELEMENT[child.local])
      out += FIELD_OF_ELEMENT[child.local];
    else if (child.uri === TEXT && child.local === 's')
      out += ' '.repeat(Number(attributeOf(child, TEXT, 'c') ?? '1') || 1);
    else if (child.uri === TEXT && child.local === 'tab') out += ' ';
    else out += wordsOf(child);
  }
  return out;
}

const paragraphsOf = (element: XmlElement) =>
  childElements(element)
    .filter((p) => p.uri === TEXT && p.local === 'p')
    .map(wordsOf)
    .join(' ')
    .trim();

// A header's or footer's places: its regions, or its paragraphs in the centre; none when it is not shown.
function bandOf(element: XmlElement | undefined): PrintBand {
  if (!element || attributeOf(element, STYLE, 'display') === 'false') return {};
  const region = (local: string) => {
    const e = childElement(element, STYLE, local);
    return e ? paragraphsOf(e) : '';
  };
  const regions = ['region-left', 'region-center', 'region-right'].some(
    (local) => childElement(element, STYLE, local) !== undefined,
  );
  const [l, c, r] = regions
    ? [region('region-left'), region('region-center'), region('region-right')]
    : ['', paragraphsOf(element), ''];
  return { ...(l ? { l } : {}), ...(c ? { c } : {}), ...(r ? { r } : {}) };
}

// Each named element of a kind among the roots' style containers.
function named(
  roots: readonly XmlElement[],
  containers: readonly string[],
  local: string,
): Map<string, XmlElement> {
  const out = new Map<string, XmlElement>();
  for (const root of roots)
    for (const container of containers) {
      const found = childElement(root, OFFICE, container);
      for (const e of found ? childElements(found) : []) {
        const name = attributeOf(e, STYLE, 'name');
        if (e.uri === STYLE && e.local === local && name !== undefined) out.set(name, e);
      }
    }
  return out;
}

const inchesOf = (value: string | undefined) => {
  const pt = odfLengthToPt(value);
  return pt === undefined ? undefined : Math.round((pt / 72) * 10_000) / 10_000;
};

/** Each table style's print settings among a file's style containers, by the table's style name. */
export function odsPrints(
  roots: readonly XmlElement[],
  locale: string,
): (tableStyle: string | undefined) => OdsPrintRead {
  const tables = named(roots, ['automatic-styles', 'styles'], 'style');
  const masters = named(roots, ['master-styles'], 'master-page');
  const layouts = named(roots, ['automatic-styles', 'styles'], 'page-layout');
  return (tableStyle) => {
    const style = tableStyle === undefined ? undefined : tables.get(tableStyle);
    const master = masters.get(
      (style && attributeOf(style, STYLE, 'master-page-name')) || ODS_DEFAULT_MASTER,
    );
    const layoutName = master && attributeOf(master, STYLE, 'page-layout-name');
    const layout = layoutName === undefined ? undefined : layouts.get(layoutName);
    const props = layout && childElement(layout, STYLE, 'page-layout-properties');
    return printOf(props, master, locale);
  };
}

function printOf(
  props: XmlElement | undefined,
  master: XmlElement | undefined,
  locale: string,
): OdsPrintRead {
  let nearest = false;
  const take = <T>(n: { value: T; nearest: boolean }) => {
    nearest ||= n.nearest;
    return n.value;
  };
  const at = (ns: string, local: string) => (props ? attributeOf(props, ns, local) : undefined);
  const width = odfLengthToPt(at(FO, 'page-width'));
  const height = odfLengthToPt(at(FO, 'page-height'));
  const found = width === undefined || height === undefined ? null : paperOfPoints(width, height);
  if (width !== undefined && height !== undefined && !found) nearest = true;
  const orientation = at(STYLE, 'print-orientation');
  const landscape = orientation ? orientation === 'landscape' : (found?.landscape ?? false);

  const x = at(STYLE, 'scale-to-X') ?? at(LOEXT, 'scale-to-X');
  const y = at(STYLE, 'scale-to-Y') ?? at(LOEXT, 'scale-to-Y');
  const pages = at(STYLE, 'scale-to-pages');
  const percent = at(STYLE, 'scale-to');
  const scale =
    x !== undefined || y !== undefined
      ? take(fitOfPages(Number(x ?? 0), Number(y ?? 0)))
      : pages !== undefined
        ? take(fitOfPages(Number(pages), Number(pages)))
        : take(scaleOfPercent(percent ? parseFloat(percent) : 100));

  const all = inchesOf(at(FO, 'margin'));
  const side = (local: string, normal: number) =>
    inchesOf(at(FO, `margin-${local}`)) ?? all ?? (props ? 0 : normal);
  const normal = PRINT_MARGINS_IN.normal;
  const margins = take(
    marginsOfInches({
      t: side('top', normal.t),
      r: side('right', normal.r),
      b: side('bottom', normal.b),
      l: side('left', normal.l),
    }),
  );
  const printed = (at(STYLE, 'print') ?? '').split(/\s+/);
  const centring = at(STYLE, 'table-centering') ?? 'none';
  const head = take(bandWithin(bandOf(master && childElement(master, STYLE, 'header'))));
  const foot = take(bandWithin(bandOf(master && childElement(master, STYLE, 'footer'))));
  return {
    print: {
      ...resolvePrint(undefined, locale),
      paper: found?.paper ?? defaultPaper(locale),
      ...(found ? {} : { paperDefault: true as const }),
      landscape,
      scale,
      margins,
      grid: printed.includes('grid'),
      notes: printed.includes('annotations'),
      order: at(STYLE, 'print-page-order') === 'ltr' ? 'over' : 'down',
      align: {
        h: centring === 'horizontal' || centring === 'both' ? 'c' : 'l',
        v: centring === 'vertical' || centring === 'both' ? 'm' : 't',
      },
      head,
      foot,
    },
    nearest,
  };
}

// A place's words as a paragraph, each field its element.
const FIELD_XML: Readonly<Record<string, string>> = {
  page: '<text:page-number>1</text:page-number>',
  pages: '<text:page-count>1</text:page-count>',
  title: '<text:title/>',
  sheet: '<text:sheet-name>???</text:sheet-name>',
  date: '<text:date/>',
  time: '<text:time/>',
};

function paragraphXml(words: string): string {
  const parts = words.split(/\{(page|pages|title|sheet|date|time)\}/);
  const inner = parts.map((part, i) => (i % 2 ? FIELD_XML[part]! : escapeXmlText(part))).join('');
  return `<text:p>${inner}</text:p>`;
}

function bandXml(local: 'header' | 'footer', band: PrintBand): string {
  if (!band.l && !band.c && !band.r) return `<style:${local} style:display="false"/>`;
  const region = (place: 'l' | 'c' | 'r', name: string) =>
    band[place] ? `<style:region-${name}>${paragraphXml(band[place])}</style:region-${name}>` : '';
  return `<style:${local}>${region('l', 'left')}${region('c', 'center')}${region('r', 'right')}</style:${local}>`;
}

const inches = (n: number) => `${n}in`;

/** A page layout's properties for a sheet's print settings, and whether any was written as the nearest ODF holds. */
export function odsPageLayoutXml(name: string, print: FilePrint): string {
  const paper = PAPER_POINTS[print.paper];
  const [width, height] = print.landscape
    ? [paper.height, paper.width]
    : [paper.width, paper.height];
  const m = typeof print.margins === 'string' ? PRINT_MARGINS_IN[print.margins] : print.margins;
  const scale =
    print.scale === 'normal'
      ? 'style:scale-to="100%"'
      : typeof print.scale === 'object'
        ? `style:scale-to="${print.scale.percent}%"`
        : print.scale === 'width'
          ? 'style:scale-to-X="1"'
          : print.scale === 'height'
            ? 'style:scale-to-Y="1"'
            : 'style:scale-to-X="1" style:scale-to-Y="1"';
  const centring =
    print.align.h === 'c' && print.align.v === 'm'
      ? 'both'
      : print.align.h === 'c'
        ? 'horizontal'
        : print.align.v === 'm'
          ? 'vertical'
          : 'none';
  const area = (local: string) =>
    `<style:${local}-style><style:header-footer-properties fo:min-height="0in" fo:margin-${local === 'header' ? 'bottom' : 'top'}="0in"/></style:${local}-style>`;
  return (
    `<style:page-layout style:name="${name}"><style:page-layout-properties` +
    // A sheet with no paper of its own leaves it to the reader's locale, as LiveDoc does (D597).
    (print.paperDefault ? '' : ` fo:page-width="${width}pt" fo:page-height="${height}pt"`) +
    ` style:print-orientation="${print.landscape ? 'landscape' : 'portrait'}"` +
    ` fo:margin-top="${inches(m.t)}" fo:margin-bottom="${inches(m.b)}"` +
    ` fo:margin-left="${inches(m.l)}" fo:margin-right="${inches(m.r)}"` +
    ` style:print="${print.grid ? 'grid ' : ''}${print.notes ? 'annotations ' : ''}charts drawings objects zero-values"` +
    ` style:print-page-order="${print.order === 'over' ? 'ltr' : 'ttb'}"` +
    ` style:table-centering="${centring}" ${scale}/>` +
    `${area('header')}${area('footer')}</style:page-layout>`
  );
}

/** A sheet's print settings as page layouts and master pages, one per distinct setting, in order of first use. */
export class OdsPageStyles {
  private readonly byKey = new Map<string, string>();
  private readonly layoutXml: string[] = [];
  private readonly masterXml: string[] = [];

  /** The master page printing `print`, and whether it is the nearest ODF holds (Right, Bottom). */
  master(print: FilePrint): { name: string; nearest: boolean } {
    const nearest = print.align.h === 'r' || print.align.v === 'b';
    // The page breaks are on the sheet's lines, not its page.
    const key = JSON.stringify({ ...print, paperDefault: undefined, breaks: undefined });
    const known = this.byKey.get(key);
    if (known) return { name: known, nearest };
    const n = this.byKey.size + 1;
    const name = `Mpm${n}`;
    this.layoutXml.push(odsPageLayoutXml(`pm${n}`, print));
    this.masterXml.push(
      `<style:master-page style:name="${name}" style:page-layout-name="pm${n}">` +
        `${bandXml('header', print.head)}${bandXml('footer', print.foot)}</style:master-page>`,
    );
    this.byKey.set(key, name);
    return { name, nearest };
  }

  /** The page layouts, for the styles' `office:automatic-styles`. */
  layouts(): readonly string[] {
    return this.layoutXml;
  }

  /** `office:master-styles`, or nothing when no sheet prints. */
  masterStyles(): string[] {
    return this.masterXml.length === 0
      ? []
      : ['<office:master-styles>', ...this.masterXml, '</office:master-styles>'];
  }
}
