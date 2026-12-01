// docs/specs/029-sheets/standard-mapping.md "Print settings in the file" (D597).
import { ODF_NS, parseXml } from '@livedoc/office-packages';
import { describe, expect, it } from 'vitest';
import { resolvePrint } from '../print/print-settings';
import { OdsPageStyles, odsPrints } from './ods-print';

const NS = Object.entries(ODF_NS)
  .map(([prefix, uri]) => `xmlns:${prefix}="${uri}"`)
  .join(' ');
const prints = (styles: string, locale = 'en-GB') => {
  const parsed = parseXml(`<office:document ${NS}>${styles}</office:document>`);
  if (!parsed.ok) throw new Error('xml');
  return odsPrints([parsed.root], locale);
};
const layout = (props: string, name = 'pm1') =>
  `<style:page-layout style:name="${name}"><style:page-layout-properties ${props}/></style:page-layout>`;

describe('reading ODF print settings', () => {
  it('reads LibreOffice’s Default master page for a table naming none', () => {
    const read = prints(
      `<office:automatic-styles>${layout(
        'fo:page-width="21.001cm" fo:page-height="29.7cm" style:print-orientation="portrait" fo:margin="2cm" ' +
          'style:print="charts drawings objects zero-values" style:scale-to="100%"',
      )}</office:automatic-styles>` +
        '<office:master-styles><style:master-page style:name="Default" style:page-layout-name="pm1">' +
        '<style:header><text:p><text:sheet-name>???</text:sheet-name></text:p></style:header>' +
        '<style:footer><text:p>Page <text:page-number>1</text:page-number></text:p></style:footer>' +
        '</style:master-page></office:master-styles>',
    )(undefined);
    expect(read).toEqual({
      print: {
        ...resolvePrint(undefined, 'en-GB'),
        paper: 'a4',
        scale: 'normal',
        margins: { t: 0.7874, r: 0.7874, b: 0.7874, l: 0.7874 },
        grid: false,
        head: { c: '{sheet}' },
        foot: { c: 'Page {page}' },
      },
      nearest: false,
    });
  });

  it('reads a table style’s own master page, its regions, fits and centring', () => {
    const read = prints(
      '<office:automatic-styles>' +
        '<style:style style:name="ta1" style:family="table" style:master-page-name="Mine"/>' +
        layout(
          'fo:page-width="842pt" fo:page-height="595pt" fo:margin-top="0.25in" fo:margin-bottom="0.25in" ' +
            'fo:margin-left="0.25in" fo:margin-right="0.25in" style:print="grid" style:print-page-order="ltr" ' +
            'style:table-centering="both" loext:scale-to-X="1" loext:scale-to-Y="0"',
          'pm2',
        ) +
        '</office:automatic-styles><office:master-styles>' +
        '<style:master-page style:name="Mine" style:page-layout-name="pm2"><style:header style:display="false"/>' +
        '<style:footer><style:region-left><text:p><text:title>T</text:title><text:tab/><text:span>v2</text:span></text:p></style:region-left>' +
        '<style:region-right><text:p><text:page-number/><text:s text:c="2"/>of <text:page-count/></text:p></style:region-right>' +
        '</style:footer></style:master-page></office:master-styles>',
    )('ta1');
    expect(read.print).toMatchObject({
      paper: 'a4',
      landscape: true,
      scale: 'width',
      margins: 'narrow',
      grid: true,
      order: 'over',
      align: { h: 'c', v: 'm' },
      head: {},
      foot: { l: '{title} v2', r: '{page}  of {pages}' },
    });
    expect(read.nearest).toBe(false);
  });

  it('reads a paper it does not offer and a fit to several pages as the nearest, named', () => {
    const read = prints(
      `<office:automatic-styles>${layout('fo:page-width="10cm" fo:page-height="15cm" style:scale-to-pages="3"')}</office:automatic-styles>` +
        '<office:master-styles><style:master-page style:name="Default" style:page-layout-name="pm1"/></office:master-styles>',
      'en-US',
    )(undefined);
    expect(read.print).toMatchObject({ paper: 'letter', paperDefault: true, scale: 'page' });
    expect(read.nearest).toBe(true);
  });

  it('reads Show Notes from the comments LibreOffice prints (D599)', () => {
    const read = prints(
      `<office:automatic-styles>${layout('style:print="annotations zero-values"')}</office:automatic-styles>` +
        '<office:master-styles><style:master-page style:name="Default" style:page-layout-name="pm1"/></office:master-styles>',
    )(undefined);
    expect(read.print.notes).toBe(true);
  });

  it('reads no master page as its suite prints', () => {
    expect(prints('')('ta9').print).toEqual({
      ...resolvePrint(undefined, 'en-GB'),
      scale: 'normal',
      grid: false,
      paperDefault: true,
    });
  });
});

describe('writing ODF print settings', () => {
  it('writes one page layout and master page per distinct setting', () => {
    const pages = new OdsPageStyles();
    const a = { ...resolvePrint(undefined, 'en-GB'), foot: { r: '{page} & {pages}' } };
    expect(pages.master(a)).toEqual({ name: 'Mpm1', nearest: false });
    expect(pages.master({ ...a })).toEqual({ name: 'Mpm1', nearest: false });
    expect(pages.master({ ...a, breaks: { rows: [3], cols: [] } })).toEqual({
      name: 'Mpm1',
      nearest: false,
    });
    expect(pages.master({ ...a, align: { h: 'r', v: 't' } })).toEqual({
      name: 'Mpm2',
      nearest: true,
    });
    expect(pages.layouts()).toHaveLength(2);
    expect(pages.layouts()[0]).toContain(
      'fo:page-width="595pt" fo:page-height="842pt" style:print-orientation="portrait"',
    );
    expect(pages.layouts()[0]).toContain('style:print="grid charts drawings objects zero-values"');
    // Show Notes as LibreOffice prints its comments (D599).
    pages.master({ ...a, grid: false, notes: true });
    expect(pages.layouts()[2]).toContain(
      'style:print="annotations charts drawings objects zero-values"',
    );
    expect(pages.layouts()[0]).toContain('style:scale-to-X="1"');
    expect(pages.masterStyles()[1]).toBe(
      '<style:master-page style:name="Mpm1" style:page-layout-name="pm1"><style:header style:display="false"/>' +
        '<style:footer><style:region-right><text:p><text:page-number>1</text:page-number> &amp; ' +
        '<text:page-count>1</text:page-count></text:p></style:region-right></style:footer></style:master-page>',
    );
  });

  it('leaves the paper to the reader for a sheet with none of its own', () => {
    const pages = new OdsPageStyles();
    pages.master({ ...resolvePrint(undefined, 'en-GB'), paperDefault: true });
    expect(pages.layouts()[0]).not.toContain('fo:page-width');
    expect(new OdsPageStyles().masterStyles()).toEqual([]);
  });
});
