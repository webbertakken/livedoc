// Pages' content scaled (docs/specs/035-pdf-documents/organising-pages.md "Scaling a page's content"): each page chosen
// drawn at its new scale, its marks, fields and links with it, and all that leads to it or measures it; a page resized
// takes its new sheet and crop box, its other boxes scaled with the content. A full rewrite of a copy: the bytes handed
// in are never touched.
import { PdfArray, PdfDict, PdfRef, type PDF, type PdfObject } from '@libpdf/core';
import type { ScaledPages } from '../engine-contract';
import type { Box } from '../mark';
import { PageScale, type PageScaled } from '../page-scale';
import { boxOf, boxWithin, shownBoxOf } from './page-box-file';
import { arrayOf, measureTo, scaleAnnotations, scaleBox } from './scale-annotations';
import { ResourceLender } from './borrowed-resources';
import { scaleContent, scalePatterns, type ScaledCopies } from './scale-content';
import { scaleDestinations, scaleStructure } from './scale-places';
import { openWriter } from './writer';

/** How far past the box it was shown within a page may show before its content is cut to it, in points. */
const CUT_PAST_PT = 0.01;

const resolved = (pdf: PDF, value: PdfObject | undefined): PdfObject | undefined =>
  value instanceof PdfRef ? (pdf.getObject(value) ?? undefined) : value;

/** The page's sheet and crop box as its new page, and its other boxes with the content, cut to it. */
function scaleBoxes(pdf: PDF, page: PdfDict, to: PageScale & { readonly box: Box }): void {
  page.set('MediaBox', arrayOf(to.box));
  page.set('CropBox', arrayOf(to.box));
  for (const key of ['TrimBox', 'BleedBox', 'ArtBox']) {
    const own = boxOf(pdf, page.get(key));
    if (!own) continue;
    const box = boxWithin(PageScale.boxTo(to, own), to.box);
    if (box) page.set(key, arrayOf(box));
    else page.delete(key);
  }
}

/** The regions of a page measured by a scale of their own, and the beads of the articles that run over it. */
function scaleRegions(pdf: PDF, page: PdfDict, to: PageScale): void {
  const regions = resolved(pdf, page.get('VP'));
  if (regions instanceof PdfArray)
    page.set(
      'VP',
      new PdfArray(
        regions.toArray().map((each) => {
          const region = resolved(pdf, each);
          if (!(region instanceof PdfDict)) return each;
          const own = region.clone();
          scaleBox(pdf, own, 'BBox', to);
          const measure = measureTo(pdf, own.get('Measure'), to.scale);
          if (measure) own.set('Measure', measure);
          return own;
        }),
      ),
    );
  const beads = resolved(pdf, page.get('B'));
  for (const each of beads instanceof PdfArray ? beads : []) {
    const bead = resolved(pdf, each);
    if (bead instanceof PdfDict) scaleBox(pdf, bead, 'R', to);
  }
}

/**
 * `bytes` with the pages of `scaled` drawn at their new scale, as a new file; null where the writer cannot read it or
 * write it, or a page is not there.
 */
export async function scalePages(
  bytes: Uint8Array,
  scaled: readonly PageScaled[],
  password: string | null,
): Promise<ScaledPages | null> {
  const pdf = await openWriter(bytes, password);
  if (!pdf) return null;
  try {
    const all = pdf.getPages();
    if (scaled.length === 0 || scaled.some(({ page }) => !all[page])) return null;
    const scales = new Map<number, PageScale>();
    const copies: ScaledCopies = { patterns: new Map(), lender: new ResourceLender(pdf) };
    const annotations = new Set<PdfObject>();
    let marks = 0;
    let patterns = 0;
    for (const { page: at, to } of scaled) {
      const page = all[at]!;
      if (scales.has(page.ref.objectNumber)) return null;
      scales.set(page.ref.objectNumber, to);
      const shown = shownBoxOf(pdf, page.dict);
      const covered = PageScale.boxTo(to, shown);
      const seen = to.box ?? shown;
      const past = Math.max(
        covered[0] - seen[0],
        covered[1] - seen[1],
        seen[2] - covered[2],
        seen[3] - covered[3],
      );
      patterns += scalePatterns(pdf, page.dict, to, copies);
      scaleContent(pdf, page.dict, to, past > CUT_PAST_PT ? shown : null);
      marks += scaleAnnotations(pdf, page.dict, to, annotations);
      scaleRegions(pdf, page.dict, to);
      if (to.box) scaleBoxes(pdf, page.dict, { ...to, box: to.box });
      page.dict.delete('Thumb');
    }
    const places = scaleDestinations(pdf, scales);
    scaleStructure(pdf, scales);
    return { bytes: (await pdf.save()) as Uint8Array<ArrayBuffer>, marks, patterns, places };
  } catch {
    return null;
  }
}
