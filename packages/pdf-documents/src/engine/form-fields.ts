// A file's form fields as the writer reads them (docs/specs/035-pdf-documents/building-fields.md "A field of the
// file"): a widget's field, and what a field holds or takes from the fields above it (ISO 32000-2, 12.7.4).
import { PdfDict, PdfNumber, PdfRef, type PDF, type PdfObject } from '@libpdf/core';
import { inherited } from './inherited';

/** A dictionary, or the one a reference names; null where it is none. */
export const formDictOf = (pdf: PDF, value: unknown): PdfDict | null => {
  const held = value instanceof PdfRef ? pdf.getObject(value) : value;
  return held instanceof PdfDict ? held : null;
};

/** The field a widget shows: the widget itself where it carries the field's name, else its parent. */
export function fieldOf(pdf: PDF, widget: PdfDict): PdfDict {
  if (widget.has('T')) return widget;
  return formDictOf(pdf, widget.get('Parent')) ?? widget;
}

/** What a field holds, or the nearest field above it, read through a reference; undefined where none does. */
export function fieldValue(pdf: PDF, dict: PdfDict, key: string): PdfObject | undefined {
  const held = inherited(pdf, dict, key);
  return held instanceof PdfRef ? (pdf.getObject(held) ?? undefined) : held;
}

/** A field's flags, its own or the nearest of its parents'; 0 where none holds any. */
export function flagsOf(pdf: PDF, field: PdfDict): number {
  const flags = fieldValue(pdf, field, 'Ff');
  return flags instanceof PdfNumber ? flags.value : 0;
}

/** The name of a widget's state when on: its normal appearance's other than Off; undefined where it has none. */
export function onStateOf(pdf: PDF, widget: PdfDict): string | undefined {
  const normal = formDictOf(pdf, formDictOf(pdf, widget.get('AP'))?.get('N'));
  return [...(normal?.keys() ?? [])].map(({ value }) => value).find((name) => name !== 'Off');
}
