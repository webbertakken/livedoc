// Flattening (docs/specs/035-pdf-documents/document-tools.md "Flattening"): marks, fields or both written into the
// page content, so they are no longer marks or fields. What is written is what the page shows: a hidden mark or field
// is removed, links stay links, and a mark's replies and pop-up note leave with it, never drawn. A full rewrite of a
// copy: the bytes handed in are never touched.
import { PdfArray, PdfDict, PdfRef, type PDF } from '@libpdf/core';
import type { Flattened, FlattenTarget } from '../engine-contract';
import { holdList } from './page-annotations';
import { openWriter } from './writer';

/** Whether an annotation answers another (a reply or a state), not grouped with it. */
function isReply(pdf: PDF, entry: unknown): boolean {
  const dict = entry instanceof PdfRef ? pdf.getObject(entry) : entry;
  if (!(dict instanceof PdfDict) || !dict.has('IRT')) return false;
  const kind = dict.getName('RT')?.value;
  return kind === undefined || kind === 'R';
}

/** Takes every reply off the pages, so none is drawn: its words leave with its thread. */
function removeReplies(pdf: PDF): void {
  for (const page of pdf.getPages()) {
    holdList(pdf, page);
    const list = page.dict.getArray('Annots');
    if (!list) continue;
    const kept = list.toArray().filter((entry) => !isReply(pdf, entry));
    if (kept.length < list.length) page.dict.set('Annots', new PdfArray(kept));
  }
}

/**
 * `bytes` with `target` written into the page content, as a new file; null where the writer cannot read it or write
 * it. `marks` counts the marks drawn, `fields` the fields flattened.
 */
export async function flatten(
  bytes: Uint8Array,
  target: FlattenTarget,
  password: string | null,
): Promise<Flattened | null> {
  const pdf = await openWriter(bytes, password);
  if (!pdf) return null;
  try {
    let fields = 0;
    let marks = 0;
    if (target !== 'marks') {
      const form = pdf.getForm();
      if (form) {
        fields = form.getFields().length;
        form.flatten();
      }
    }
    if (target !== 'fields') {
      removeReplies(pdf);
      marks = pdf.flattenAnnotations();
    }
    return { bytes: (await pdf.save()) as Uint8Array<ArrayBuffer>, marks, fields };
  } catch {
    return null;
  }
}
