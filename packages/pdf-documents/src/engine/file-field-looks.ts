// A file's own fields' looks, read with the writer (docs/specs/035-pdf-documents/building-fields.md "A field of the
// file": Look): each place's widget's `MK` `BC`, `BG` and `R`, its `BS` (or its `Border`), and the `DA` that holds for
// it, its own, its field's or a field's above or the form's, with the base name of the `DR` font that `DA` names. The
// reader reads none of these; the writer reads the stored file, by each widget's object number.
import { PdfArray, PdfDict, PdfName, PdfNumber, PdfRef, PdfString, type PDF } from '@libpdf/core';
import { FileFieldChanges, type FileFieldPlaceId } from '../file-field-change';
import { FileFieldLooks, type FileFieldLook, type FileFieldLookKeys } from '../file-field-look';
import { PDF_MAX_FIELDS, PDF_MAX_TREE_DEPTH } from '../limits';

const dictOf = (pdf: PDF, value: unknown): PdfDict | null => {
  const held = value instanceof PdfRef ? pdf.getObject(value) : value;
  return held instanceof PdfDict ? held : null;
};

/** A colour array's parts, or a number array's; undefined where it is none or holds another kind. */
function numbersOf(pdf: PDF, value: unknown): readonly number[] | undefined {
  const held = value instanceof PdfRef ? pdf.getObject(value) : value;
  if (!(held instanceof PdfArray)) return undefined;
  const parts: number[] = [];
  for (let n = 0; n < held.length; n += 1) {
    const part = held.at(n);
    if (!(part instanceof PdfNumber)) return undefined;
    parts.push(part.value);
  }
  return parts;
}

/** The `DA` that holds for a widget: its own, else its field's or the nearest above, else the form's. */
function daOf(pdf: PDF, widget: PdfDict, form: PdfDict | null): string | undefined {
  let at: PdfDict | null = widget;
  for (let depth = 0; at && depth < PDF_MAX_TREE_DEPTH; depth += 1) {
    const da = at.get('DA');
    if (da instanceof PdfString) return da.asString();
    at = dictOf(pdf, at.get('Parent'));
  }
  const da = form?.get('DA');
  return da instanceof PdfString ? da.asString() : undefined;
}

/** The base name of the form's `DR` font a `DA` names; undefined where the form holds none of that name. */
function baseFontOf(pdf: PDF, form: PdfDict | null, da: string | undefined): string | undefined {
  const name = /\/([^\s/]+)\s+[-+.\d]+\s+Tf/.exec(da ?? '')?.[1];
  const fonts = dictOf(pdf, dictOf(pdf, form?.get('DR'))?.get('Font'));
  const font = name ? dictOf(pdf, fonts?.get(name)) : null;
  const base = font?.get('BaseFont');
  return base instanceof PdfName ? base.value : undefined;
}

/** A widget's look keys, as the file holds them. */
function keysOf(pdf: PDF, widget: PdfDict, form: PdfDict | null): FileFieldLookKeys {
  const mk = dictOf(pdf, widget.get('MK'));
  const bs = dictOf(pdf, widget.get('BS'));
  const border = numbersOf(pdf, widget.get('Border'));
  const width = bs?.get('W');
  const style = bs?.get('S');
  const r = mk?.get('R');
  const da = daOf(pdf, widget, form);
  const baseFont = baseFontOf(pdf, form, da);
  const bc = numbersOf(pdf, mk?.get('BC'));
  const bg = numbersOf(pdf, mk?.get('BG'));
  return {
    ...(bc ? { bc } : {}),
    ...(bg ? { bg } : {}),
    ...(r instanceof PdfNumber ? { r: r.value } : {}),
    ...(width instanceof PdfNumber
      ? { width: width.value }
      : border && border.length >= 3
        ? { width: border[2]! }
        : {}),
    ...(style instanceof PdfName ? { style: style.value } : {}),
    ...(da === undefined ? {} : { da }),
    ...(baseFont === undefined ? {} : { baseFont }),
  };
}

/** Each place of the file's fields' look, by its widget's object name; at most PDF_MAX_FIELDS. */
export function readFileFieldLooks(pdf: PDF | null): ReadonlyMap<FileFieldPlaceId, FileFieldLook> {
  const looks = new Map<FileFieldPlaceId, FileFieldLook>();
  if (!pdf) return looks;
  const form = dictOf(pdf, pdf.getCatalog().get('AcroForm'));
  if (!form) return looks;
  for (const page of pdf.getPages()) {
    const annots = page.dict.get('Annots');
    const list = annots instanceof PdfRef ? pdf.getObject(annots) : annots;
    if (!(list instanceof PdfArray)) continue;
    for (let n = 0; n < list.length && looks.size < PDF_MAX_FIELDS; n += 1) {
      const entry = list.at(n);
      if (!(entry instanceof PdfRef)) continue;
      const widget = dictOf(pdf, entry);
      if (widget?.getName('Subtype')?.value !== 'Widget') continue;
      looks.set(
        FileFieldChanges.idOf(entry.objectNumber),
        FileFieldLooks.read(keysOf(pdf, widget, form)),
      );
    }
  }
  return looks;
}
