import { describe, expect, it } from 'vitest';
import { PdfChange } from '../pdf-change';
import { PdfLiveChanges } from '../live-changes';
import { ObjectName, TextBoxEntry } from '../text-box-entry';
import { markFaceFiles, objectsPdf, pageNamesOf, tabbedPdf, textPdf } from '../testing/fixtures';
import { PdfArray, type PdfRef } from '@libpdf/core';
import { tabsOf } from './tab-orders';
import { openWriter } from './writer';
import { bakeLiveChanges } from './bake-live-changes';
import type { TextRewrite } from './text-rewrite';

// editing-text.md "Guards": a page that fails a guard refuses the bake by name, naming the page; the edit is kept.
describe('a bake over a page that fails a guard', () => {
  it('is refused as edit-guard, naming the page and the guard', async () => {
    const stored = await textPdf(1);
    const [page] = await pageNamesOf(stored);
    const doc = PdfLiveChanges.load();
    PdfChange.apply(
      doc,
      PdfChange.editTextBox(page!, TextBoxEntry.of([[0]], [{ text: 'Hi', look: 0 }])),
    );
    const rewrite: TextRewrite = async () => ({
      guardFailed: { page: 1, reason: 'readback', share: 0 },
    });
    const baked = await bakeLiveChanges({
      stored,
      liveChanges: PdfLiveChanges.encode(doc),
      pictures: new Map(),
      faces: markFaceFiles,
      rewrite,
    });
    expect(baked).toEqual({
      ok: false,
      refusal: 'edit-guard',
      guard: { page: 1, reason: 'readback' },
    });
    expect(PdfLiveChanges.textBoxEdits(doc)).toHaveLength(1);
  });
});

// objects.md "In the file": a picture or a shape placed or deleted is a rewrite, handed to the rewrite with the boxes.
describe('a bake over a placed or deleted object', () => {
  it('hands the objects to the rewrite and answers a rewrite', async () => {
    const stored = objectsPdf();
    const [page] = await pageNamesOf(stored);
    const doc = PdfLiveChanges.load();
    PdfChange.apply(doc, PdfChange.removeObject(page!, ObjectName.of(0)));
    let handed: unknown = null;
    const rewrite: TextRewrite = async (bytes, edits, options) => {
      handed = { edits, objects: options.objects };
      return { bytes: bytes.slice(), count: 0, lost: 0, faces: [] };
    };
    const baked = await bakeLiveChanges({
      stored,
      liveChanges: PdfLiveChanges.encode(doc),
      pictures: new Map(),
      faces: null,
      rewrite,
    });
    expect(handed).toEqual({ edits: [], objects: [{ page, object: 'o:0', place: null }] });
    expect(baked).toMatchObject({ ok: true, kind: 'rewrite' });
  });
});

// building-fields.md "Tab order and calculation order": a page's tab order set is written as its Tabs.
describe('a bake over a tab order set', () => {
  it('writes the page’s Tabs, an addition', async () => {
    const stored = tabbedPdf();
    const [first, second] = await pageNamesOf(stored);
    const doc = PdfLiveChanges.load();
    PdfChange.apply(doc, PdfChange.setPageTabs(first!, null, 'columns')!);
    PdfChange.apply(doc, PdfChange.setPageTabs(second!, null, 'structure')!);
    const baked = await bakeLiveChanges({
      stored,
      liveChanges: PdfLiveChanges.encode(doc),
      pictures: new Map(),
      faces: null,
    });
    if (!baked.ok) throw new Error('the bake was refused');
    expect(baked).toMatchObject({ kind: 'addition' });
    expect(tabsOf((await openWriter(baked.bytes, null))!)).toEqual(['C', 'S']);
  });
});

// building-fields.md "Tab order and calculation order": By hand.
describe('a bake over an order by hand', () => {
  it('writes the page’s widgets in it and takes its Tabs away', async () => {
    const stored = tabbedPdf();
    const [first] = await pageNamesOf(stored);
    const doc = PdfLiveChanges.load();
    PdfChange.apply(doc, PdfChange.setPageTabs(first!, null, { hand: ['ref#0', 'given#0'] })!);
    const baked = await bakeLiveChanges({
      stored,
      liveChanges: PdfLiveChanges.encode(doc),
      pictures: new Map(),
      faces: null,
    });
    if (!baked.ok) throw new Error('the bake was refused');
    const pdf = (await openWriter(baked.bytes, null))!;
    expect(tabsOf(pdf)).toEqual([null, null]);
    const annots = pdf.getPages()[0]!.dict.get('Annots') as PdfArray;
    const numbers = Array.from(
      { length: annots.length },
      (_, at) => (annots.at(at) as PdfRef).objectNumber,
    );
    // town 5, surname 6, given 7, ref 8: ref and given first, the rest as declared.
    expect(numbers).toEqual([8, 7, 5, 6]);
  });
});
