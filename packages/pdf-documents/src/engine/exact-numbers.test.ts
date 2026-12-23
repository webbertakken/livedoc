// docs/specs/035-pdf-documents/saving.md "What is kept untouched": a rewrite writes a number as the file had it. The
// writer's own save rounded every one to five places, which the repo's patch of it changes.
import { PDF } from '@libpdf/core';
import { describe, expect, it } from 'vitest';
import { rawPdf, stream } from '../testing/fixtures';

/** A page whose Type 3 font counts 2,048 units to its size, drawing in a slide's units of 1/12700 of a point. */
const fineUnits = () =>
  rawPdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.276 841.89] /Contents 4 0 R /Resources << /Font << /F 5 0 R >> /Pattern << /P 6 0 R >> >> >>',
    stream('', ''),
    '<< /Type /Font /Subtype /Type3 /FontBBox [0 0 2048 2048] /FontMatrix [0.00048828125 0 0 0.00048828125 0 0] /CharProcs << >> /Encoding << /Differences [] >> /FirstChar 0 /LastChar 0 /Widths [0] >>',
    stream(
      '/Type /Pattern /PatternType 1 /PaintType 1 /TilingType 1 /BBox [0 0 1 1] /XStep 1 /YStep 1 /Resources << >> /Matrix [.0000787402 0 0 -.0000787402 -0.5 100]',
      '',
    ),
  ]);

describe('a number of the file', () => {
  it('is written as it was by a save of the whole file', async () => {
    const pdf = await PDF.load(fineUnits());
    pdf.getCatalog().dirty = true;
    const written = Buffer.from(await pdf.save()).toString('latin1');
    expect(written).toMatch(/\[\s*0\.00048828125 0 0 0\.00048828125 0 0\s*\]/);
    expect(written).toMatch(/\[\s*0\.0000787402 0 0 -0\.0000787402 -0\.5 /);
    expect(written).toMatch(/\[\s*0 0 595\.276 841\.89\s*\]/);
  });
});
