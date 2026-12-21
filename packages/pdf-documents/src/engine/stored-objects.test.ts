// building-fields.md "A field of the file": a place the file shown holds past the stored file's objects is LiveDoc's
// own addition, a field built here, never a place of the file's.
import { PDF } from '@libpdf/core';
import { describe, expect, it } from 'vitest';
import { fillablePdf, textPdf } from '../testing/fixtures';
import { storedObjectCount } from './stored-objects';

describe('storedObjectCount', () => {
  it("reads a file's object count from its last trailer", () => {
    // fillablePdf holds objects 1 to 17.
    expect(storedObjectCount(fillablePdf())).toBe(18);
  });

  it('reads it from an xref stream, and from the last of an addition', async () => {
    const pdf = await PDF.load(await textPdf(1));
    const whole = (await pdf.save({ useXRefStream: true })) as Uint8Array<ArrayBuffer>;
    const count = storedObjectCount(whole);
    expect(count).toBeGreaterThan(3);
    const again = await PDF.load(whole);
    again.getPage(0)!.dict.set('Rotate', (await import('@libpdf/core')).PdfNumber.of(90));
    again.register((await import('@libpdf/core')).PdfDict.of({}));
    const added = (await again.save({ incremental: true })) as Uint8Array<ArrayBuffer>;
    expect(storedObjectCount(added)).toBeGreaterThan(count!);
  });

  it('answers null where no trailer says', () => {
    expect(storedObjectCount(new TextEncoder().encode('%PDF-1.7\nnothing'))).toBeNull();
  });
});
