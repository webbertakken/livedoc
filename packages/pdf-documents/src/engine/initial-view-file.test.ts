// document-tools.md "Initial view": read from the open action (a destination, a GoTo, a named destination), the page
// layout and the page mode; the parts set written back into them.
import { PdfName, type PDF } from '@libpdf/core';
import { beforeAll, describe, expect, it } from 'vitest';
import type { PdfEngine } from '../engine-contract';
import { PdfLiveChanges } from '../live-changes';
import { PageName } from '../page-name';
import { PdfChange, PdfChangeset } from '../pdf-change';
import { rawPdf, readerWasm } from '../testing/fixtures';
import { createPdfEngine } from './index';
import { readInitialView, writeInitialView } from './initial-view-file';
import { openWriter } from './writer';

const PAGE = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>';

/** Three pages (objects 3 to 5), the catalogue's entries as given. */
const viewPdf = (catalog: string, more: readonly string[] = []) =>
  rawPdf([
    `<< /Type /Catalog /Pages 2 0 R ${catalog} >>`,
    '<< /Type /Pages /Kids [3 0 R 4 0 R 5 0 R] /Count 3 >>',
    PAGE,
    PAGE,
    PAGE,
    ...more,
  ]);

const opened = async (catalog: string, more: readonly string[] = []): Promise<PDF> =>
  (await openWriter(viewPdf(catalog, more), null))!;

const pagesByName = (pdf: PDF) =>
  new Map(pdf.getPages().map((page) => [PageName.ofObject(page.ref.objectNumber), page]));

describe('reading the initial view', () => {
  it('reads none from a file with no open action, layout or mode', async () => {
    expect(readInitialView(await opened(''))).toEqual({
      page: null,
      pageIndex: null,
      zoom: 'default',
      display: 'default',
      panel: false,
    });
  });

  it('reads a destination’s page and zoom, the layout and the bookmarks panel', async () => {
    const read = readInitialView(
      await opened(
        '/OpenAction [4 0 R /XYZ null null 1.5] /PageLayout /TwoColumnRight /PageMode /UseOutlines',
      ),
    );
    expect(read).toEqual({
      page: 'p:4',
      pageIndex: 1,
      zoom: 1.5,
      display: 'two-continuous-cover',
      panel: true,
    });
  });

  it('reads the fits as LiveDoc’s, an XYZ of 0 as Default, a scale past the limits at the nearer end', async () => {
    const zoom = async (action: string) =>
      readInitialView(await opened(`/OpenAction ${action}`)).zoom;
    expect(await zoom('[3 0 R /Fit]')).toBe('fit-page');
    expect(await zoom('[3 0 R /FitBV 0]')).toBe('fit-page');
    expect(await zoom('[3 0 R /FitH 700]')).toBe('fit-width');
    expect(await zoom('[3 0 R /XYZ 0 0 0]')).toBe('default');
    expect(await zoom('[3 0 R /XYZ null null 500]')).toBe(64);
  });

  it('follows a GoTo and a named destination; another action reads as none', async () => {
    expect(
      readInitialView(await opened('/OpenAction << /S /GoTo /D [5 0 R /Fit] >>')),
    ).toMatchObject({ page: 'p:5', pageIndex: 2, zoom: 'fit-page' });
    expect(
      readInitialView(
        await opened('/OpenAction << /S /GoTo /D (end) >> /Names << /Dests 6 0 R >>', [
          '<< /Names [(end) [5 0 R /FitH null]] >>',
        ]),
      ),
    ).toMatchObject({ page: 'p:5', zoom: 'fit-width' });
    expect(readInitialView(await opened('/OpenAction << /S /JavaScript /JS (1) >>'))).toMatchObject(
      { page: null, zoom: 'default' },
    );
  });

  it('reads another page mode as no panel, and a layout it does not list as Default', async () => {
    expect(
      readInitialView(await opened('/PageMode /UseThumbs /PageLayout /Sideways')),
    ).toMatchObject({ panel: false, display: 'default' });
  });
});

describe('writing the initial view', () => {
  it('writes a page and zoom as the open action, a display and the panel', async () => {
    const pdf = await opened('/OpenAction << /S /JavaScript /JS (1) >>');
    expect(
      writeInitialView(
        pdf,
        { page: 'p:4', zoom: 2, display: 'two', panel: true },
        pagesByName(pdf),
      ),
    ).toEqual({ open: 'set', layout: 'set', mode: 'set' });
    expect(readInitialView(pdf)).toEqual({
      page: 'p:4',
      pageIndex: 1,
      zoom: 2,
      display: 'two',
      panel: true,
    });
  });

  it('keeps the file’s own page where only the zoom is set, and its zoom where only the page is', async () => {
    const pdf = await opened('/OpenAction [5 0 R /FitH null]');
    writeInitialView(pdf, { zoom: 'fit-page' }, pagesByName(pdf));
    expect(readInitialView(pdf)).toMatchObject({ page: 'p:5', zoom: 'fit-page' });
    writeInitialView(pdf, { page: 'p:4' }, pagesByName(pdf));
    expect(readInitialView(pdf)).toMatchObject({ page: 'p:4', zoom: 'fit-page' });
  });

  it('takes the open action away at page 1 and Default, the layout at Default; unticked is UseNone', async () => {
    const pdf = await opened(
      '/OpenAction [4 0 R /Fit] /PageLayout /SinglePage /PageMode /UseOutlines',
    );
    expect(
      writeInitialView(
        pdf,
        { page: 'p:3', zoom: 'default', display: 'default', panel: false },
        pagesByName(pdf),
      ),
    ).toEqual({ open: 'removed', layout: 'removed', mode: 'set' });
    const catalog = pdf.getCatalog();
    expect(catalog.has('OpenAction')).toBe(false);
    expect(catalog.has('PageLayout')).toBe(false);
    expect(catalog.get('PageMode')).toEqual(PdfName.of('UseNone'));
  });

  it('writes Default on another page as XYZ 0, and nothing where none is set', async () => {
    const pdf = await opened('/PageMode /UseThumbs');
    writeInitialView(pdf, { page: 'p:5' }, pagesByName(pdf));
    expect(readInitialView(pdf)).toMatchObject({ page: 'p:5', zoom: 'default' });
    expect(writeInitialView(pdf, {}, pagesByName(pdf))).toBeNull();
    expect(pdf.getCatalog().get('PageMode')).toEqual(PdfName.of('UseThumbs'));
  });

  it('opens at the first page where the page set is no longer there', async () => {
    const pdf = await opened('');
    writeInitialView(pdf, { page: 'n:gone', zoom: 0.5 }, pagesByName(pdf));
    expect(readInitialView(pdf)).toMatchObject({ page: 'p:3', zoom: 0.5 });
  });
});

describe('the initial view in the engine and the bake', () => {
  let engine: PdfEngine;
  const logged: string[] = [];
  beforeAll(async () => {
    engine = await createPdfEngine({ wasm: readerWasm(), log: (line) => logged.push(line) });
  });

  it('reads the stored file’s for the surface and Properties, and bakes the parts set as an addition', async () => {
    const stored = viewPdf('/OpenAction [4 0 R /FitH null] /PageMode /UseThumbs');
    expect((await engine.open(stored)).ok).toBe(true);
    const own = { page: 'p:4', zoom: 'fit-width', display: 'default', panel: false };
    expect(await engine.documentInitialView()).toEqual(own);
    expect((await engine.documentProperties())?.initialView).toEqual(own);

    const doc = PdfLiveChanges.load();
    const change = PdfChange.setInitialView(false, { zoom: 1.25, display: 'two-continuous' })!;
    expect(PdfChangeset.apply(doc, [change]).ok).toBe(true);
    expect(PdfChange.setInitialView(true, {})).toBeNull();
    const baked = await engine.bake(PdfLiveChanges.encode(doc));
    if (!baked.ok) throw new Error(baked.refusal);
    expect(baked.kind).toBe('addition');
    expect(logged).toContain('[pdf] initial-view-written open=set layout=set mode=kept');
    const written = (await openWriter(baked.bytes, null))!;
    expect(readInitialView(written)).toMatchObject({
      page: 'p:4',
      zoom: 1.25,
      display: 'two-continuous',
      panel: false,
    });
    expect(written.getCatalog().get('PageMode')).toEqual(PdfName.of('UseThumbs'));
  });
});
