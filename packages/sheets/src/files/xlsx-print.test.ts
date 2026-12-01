// docs/specs/029-sheets/standard-mapping.md "Print settings in the file" (D597).
import { parseXml } from '@livedoc/office-packages';
import { describe, expect, it } from 'vitest';
import { resolvePrint } from '../print/print-settings';
import {
  bandOfXlsxCodes,
  readXlsxPrint,
  xlsxCodesOfBand,
  xlsxPrintMerged,
  xlsxPrintOwn,
} from './xlsx-print';
import { SPREADSHEETML_NS } from './xlsx-parts';

const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const read = (children: string, locale = 'en-GB') => {
  const parsed = parseXml(
    `<worksheet xmlns="${SPREADSHEETML_NS}" xmlns:r="${R}">${children}</worksheet>`,
  );
  if (!parsed.ok) throw new Error('xml');
  const out = readXlsxPrint(parsed.root, SPREADSHEETML_NS, locale);
  return { ...out, read: out.read.map((e) => e.local) };
};

describe('reading XLSX print settings', () => {
  it('reads a file saying nothing as Excel prints it, on the locale’s paper', () => {
    const { print, read: claimed, nearest } = read('');
    expect(print).toEqual({
      ...resolvePrint(undefined, 'en-GB'),
      scale: 'normal',
      grid: false,
      paperDefault: true,
    });
    expect(read('', 'en-US').print.paper).toBe('letter');
    expect([claimed, nearest]).toEqual([[], false]);
  });

  it('reads each held attribute and claims the elements', () => {
    const {
      print,
      read: claimed,
      nearest,
    } = read(
      '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' +
        '<printOptions gridLines="1" horizontalCentered="1" verticalCentered="1"/>' +
        '<pageMargins left="0.25" right="0.25" top="0.25" bottom="0.25" header="0.3" footer="0.3"/>' +
        '<pageSetup paperSize="8" orientation="landscape" fitToWidth="1" fitToHeight="0" pageOrder="overThenDown"/>' +
        '<headerFooter><oddHeader>&amp;L&amp;F&amp;C&amp;A&amp;R&amp;D &amp;T</oddHeader><oddFooter>&amp;RPage &amp;P of &amp;N &amp;&amp; more</oddFooter></headerFooter>',
    );
    expect(print).toMatchObject({
      paper: 'a3',
      landscape: true,
      scale: 'width',
      margins: 'narrow',
      grid: true,
      order: 'over',
      align: { h: 'c', v: 'm' },
      head: { l: '{title}', c: '{sheet}', r: '{date} {time}' },
      foot: { r: 'Page {page} of {pages} & more' },
    });
    expect(claimed).toEqual(['pageSetup', 'pageMargins', 'printOptions', 'headerFooter']);
    expect(nearest).toBe(false);
  });

  it('reads fits and scales, the nearest named', () => {
    const fit = (w: string, h: string) =>
      read(
        `<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><pageSetup fitToWidth="${w}" fitToHeight="${h}"/>`,
      );
    expect([fit('0', '1').print.scale, fit('1', '1').print.scale]).toEqual(['height', 'page']);
    expect([fit('2', '0').print.scale, fit('2', '0').nearest]).toEqual(['width', true]);
    expect(read('<pageSetup scale="55"/>').print.scale).toEqual({ percent: 55 });
    expect(read('<pageSetup scale="100"/>').print.scale).toBe('normal');
    expect(read('<pageSetup scale="5"/>')).toMatchObject({
      print: { scale: { percent: 10 } },
      nearest: true,
    });
  });

  it('reads a paper it does not offer as the locale’s, named', () => {
    expect(read('<pageSetup paperSize="70"/>')).toMatchObject({
      print: { paper: 'a4' },
      nearest: true,
    });
    expect(read('<pageSetup paperSize="34"/>').print.paper).toBe('b5');
  });

  it('reads custom margins, and bounds them', () => {
    const custom = read(
      '<pageMargins left="0.5" right="0.5" top="1" bottom="4" header="0.3" footer="0.3"/>',
    );
    expect(custom.print.margins).toEqual({ t: 1, r: 0.5, b: 3, l: 0.5 });
    expect(custom.nearest).toBe(true);
  });

  it('keeps an element saying more than the model holds, still reading what it can', () => {
    const kept = read(
      `<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.5" footer="0.3"/>` +
        `<pageSetup paperSize="9" orientation="portrait" horizontalDpi="300" r:id="rId1"/>` +
        `<printOptions headings="1"/>`,
    );
    expect(kept.read).toEqual([]);
    expect(kept.print).toMatchObject({ paper: 'a4', margins: 'normal' });
  });

  it('keeps a header or footer with codes it cannot hold, its words unread', () => {
    for (const hf of [
      '<headerFooter><oddHeader>&amp;"Arial,Bold"Title</oddHeader></headerFooter>',
      '<headerFooter differentFirst="1"><oddHeader>&amp;CA</oddHeader><firstHeader>B</firstHeader></headerFooter>',
      '<headerFooter><oddHeader>&amp;CA</oddHeader><evenHeader>B</evenHeader></headerFooter>',
      '<headerFooter scaleWithDoc="0"><oddHeader>&amp;CA</oddHeader></headerFooter>',
      '<headerFooter><oddFooter>&amp;P+1</oddFooter></headerFooter>',
    ]) {
      const { read: claimed, print } = read(hf);
      expect(claimed).toEqual([]);
      expect([print.head, print.foot]).toEqual([{}, {}]);
    }
  });

  it('reads Show Notes, the notes as shown on their cells as the nearest (D599)', () => {
    const atEnd = read('<pageSetup cellComments="atEnd"/>');
    expect([atEnd.print.notes, atEnd.nearest, atEnd.read]).toEqual([true, false, ['pageSetup']]);
    const shown = read('<pageSetup cellComments="asDisplayed"/>');
    expect([shown.print.notes, shown.nearest]).toEqual([true, true]);
    expect(read('<pageSetup cellComments="none"/>').print.notes).toBe(false);
  });

  it('reads the custom page breaks, not the automatic ones, and claims them (D598)', () => {
    const out = read(
      '<rowBreaks count="3" manualBreakCount="2"><brk id="10" max="16383" man="1"/>' +
        '<brk id="20" max="16383"/><brk id="4" min="2" max="9" man="true"/></rowBreaks>' +
        '<colBreaks count="1" manualBreakCount="1"><brk id="3" max="1048575" man="1"/></colBreaks>',
    );
    expect(out.print.breaks).toEqual({ rows: [4, 10], cols: [3] });
    expect(out.read).toEqual(['rowBreaks', 'colBreaks']);
    expect(read('<rowBreaks><brk id="x" man="1"/></rowBreaks>').print.breaks).toBeUndefined();
  });

  it('cuts a place’s words past 200 characters', () => {
    const long = 'x'.repeat(230);
    const out = read(`<headerFooter><oddHeader>&amp;L${long}</oddHeader></headerFooter>`);
    expect(out.print.head.l).toHaveLength(200);
    expect(out.nearest).toBe(true);
  });
});

describe('writing XLSX print settings', () => {
  it('writes every choice, a fit through pageSetUpPr', () => {
    const out = xlsxPrintOwn({
      ...resolvePrint(undefined, 'en-US'),
      landscape: true,
      order: 'over',
      align: { h: 'c', v: 'm' },
      foot: { r: '{page} of {pages}' },
    });
    expect(out.own.map((c) => c.xml)).toEqual([
      '<printOptions gridLines="1" horizontalCentered="1" verticalCentered="1"/>',
      '<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>',
      '<pageSetup paperSize="1" fitToWidth="1" fitToHeight="0" pageOrder="overThenDown" orientation="landscape"/>',
      '<headerFooter><oddFooter>&amp;R&amp;P of &amp;N</oddFooter></headerFooter>',
    ]);
    expect(out.pageSetUpPr?.('x:')).toBe('<x:pageSetUpPr fitToPage="1"/>');
    expect(out.nearest).toBe(false);
  });

  it('writes a custom scale and margins, no fit', () => {
    const out = xlsxPrintOwn({
      ...resolvePrint(undefined, 'en-GB'),
      scale: { percent: 80 },
      margins: { t: 1, r: 0.5, b: 1, l: 0.5 },
      grid: false,
    });
    expect(out.own[0]!.xml).toBe('<printOptions/>');
    expect(out.own[2]!.xml).toBe('<pageSetup paperSize="9" scale="80" orientation="portrait"/>');
    expect(out.pageSetUpPr).toBeNull();
  });

  it('writes Show Notes as at the end of the sheet (D599)', () => {
    const out = xlsxPrintOwn({ ...resolvePrint(undefined, 'en-GB'), notes: true });
    expect(out.own[2]!.xml).toBe(
      '<pageSetup paperSize="9" fitToWidth="1" fitToHeight="0" cellComments="atEnd" orientation="portrait"/>',
    );
  });

  it('writes the custom page breaks across the whole sheet (D598)', () => {
    const out = xlsxPrintOwn({
      ...resolvePrint(undefined, 'en-GB'),
      breaks: { rows: [10, 4], cols: [3] },
    });
    expect(out.own.slice(3).map((c) => c.xml)).toEqual([
      '<rowBreaks count="2" manualBreakCount="2"><brk id="4" max="16383" man="1"/><brk id="10" max="16383" man="1"/></rowBreaks>',
      '<colBreaks count="1" manualBreakCount="1"><brk id="3" max="1048575" man="1"/></colBreaks>',
    ]);
    expect(xlsxPrintOwn(resolvePrint(undefined, 'en-GB')).own.map((c) => c.name)).toEqual([
      'printOptions',
      'pageMargins',
      'pageSetup',
    ]);
  });

  it('names Right and Bottom, written as Left and Top', () => {
    const out = xlsxPrintOwn({ ...resolvePrint(undefined, 'en-GB'), align: { h: 'r', v: 'b' } });
    expect(out.own[0]!.xml).toBe('<printOptions gridLines="1"/>');
    expect(out.nearest).toBe(true);
  });

  it('doubles an ampersand and drops places past Excel’s 255 characters', () => {
    expect(xlsxCodesOfBand({ c: 'A & B' })).toEqual({ codes: '&CA && B', nearest: false });
    const long = xlsxCodesOfBand({ l: 'a'.repeat(200), c: 'b'.repeat(100) });
    expect(long).toEqual({ codes: `&L${'a'.repeat(200)}`, nearest: true });
    expect(bandOfXlsxCodes(xlsxCodesOfBand({ l: '{sheet} & {title}', r: '{time}' }).codes)).toEqual(
      {
        l: '{sheet} & {title}',
        r: '{time}',
      },
    );
  });

  it('writes its attributes over a kept element, keeping the rest', () => {
    expect(
      xlsxPrintMerged('<x:pageSetup paperSize="70" horizontalDpi="300" r:id="rId1"/>', {
        name: 'pageSetup',
        xml: '<pageSetup paperSize="9" orientation="portrait"/>',
      }),
    ).toBe('<x:pageSetup paperSize="9" horizontalDpi="300" r:id="rId1" orientation="portrait"/>');
  });
});

describe('writing over a kept print element', () => {
  const own = (xml: string, more = {}) => ({ name: 'x', xml, ...more });

  it('keeps the file’s spelling of a value that says the same, and writes one that changed', () => {
    expect(
      xlsxPrintMerged(
        '<printOptions headings="false" gridLines="false" horizontalCentered="true"/>',
        own('<printOptions horizontalCentered="1"/>', {
          defaults: { gridLines: '0', horizontalCentered: '0' },
        }),
      ),
    ).toBe('<printOptions headings="false" gridLines="false" horizontalCentered="true"/>');
    expect(
      xlsxPrintMerged(
        '<printOptions gridLines="true"/>',
        own('<printOptions/>', { defaults: { gridLines: '0' } }),
      ),
    ).toBe('<printOptions gridLines="0"/>');
  });

  it('keeps an attribute LiveDoc lets the file keep, or leaves it out with the file', () => {
    const setup = own('<pageSetup paperSize="9" orientation="portrait"/>', {
      keptWins: ['paperSize'],
    });
    expect(xlsxPrintMerged('<pageSetup paperSize="70"/>', setup)).toBe(
      '<pageSetup paperSize="70" orientation="portrait"/>',
    );
    expect(xlsxPrintMerged('<pageSetup copies="2"/>', setup)).toBe(
      '<pageSetup copies="2" orientation="portrait"/>',
    );
  });
});
