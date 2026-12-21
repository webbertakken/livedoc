// docs/specs/035-pdf-documents/document-tools.md "Another program's headers and footers": each page's own content
// streams read for another program's artifacts, properties named from the page's /Properties looked up there.
import { PDF } from '@libpdf/core';
import { describe, expect, it } from 'vitest';
import type { PageName } from '../page-name';
import { otherHeadersPdf, pageNamesOf, textPdf } from '../testing/fixtures';
import { artifactsFound, readPageArtifacts } from './artifacts-file';

describe('readPageArtifacts', () => {
  it("reads each page's sections by its name, the named properties looked up", async () => {
    const bytes = await otherHeadersPdf(2);
    const read = readPageArtifacts(await PDF.load(bytes));
    const names = await pageNamesOf(bytes);
    expect([...read.keys()]).toEqual(names);
    expect(read.get(names[0]!)).toEqual([
      { type: 'Pagination', subtype: 'Watermark', paints: true },
      { type: 'Pagination', subtype: 'Header', paints: true },
      { type: 'Pagination', subtype: 'Footer', paints: true },
    ]);
    expect(artifactsFound(read)).toEqual({ headers: 2, watermarks: 2, backgrounds: 0 });
  });

  it('names an inserted page by the name it was given', async () => {
    const pdf = await PDF.load(await otherHeadersPdf(1));
    const object = pdf.getPages()[0]!.ref.objectNumber;
    const read = readPageArtifacts(pdf, new Map<number, PageName>([[object, 'n:inserted']]));
    expect([...read.keys()]).toEqual(['n:inserted']);
  });

  it('leaves out pages without any', async () => {
    const read = readPageArtifacts(await PDF.load(await textPdf(2)));
    expect(read.size).toBe(0);
    expect(artifactsFound(read)).toEqual({ headers: 0, watermarks: 0, backgrounds: 0 });
  });
});
