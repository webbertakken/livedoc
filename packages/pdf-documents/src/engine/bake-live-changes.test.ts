import { describe, expect, it } from 'vitest';
import { PdfChange } from '../pdf-change';
import { PdfLiveChanges } from '../live-changes';
import { ObjectName, TextBoxEntry } from '../text-box-entry';
import { markFaceFiles, objectsPdf, pageNamesOf, textPdf } from '../testing/fixtures';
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
