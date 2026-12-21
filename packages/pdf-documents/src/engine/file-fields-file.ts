// A file's own fields changed here, in the file (docs/specs/035-pdf-documents/building-fields.md "A field of the
// file"): each change written into the field and the widget the file holds, in place, never as a new field; everything
// else of the field kept as the file wrote it; a place deleted leaves its page and its field, the field the form once
// no place of it is left. Run with the writer on the file shown and on the file a bake writes.
import { PdfArray, PdfDict, PdfNumber, PdfRef, PdfString, type PDF } from '@libpdf/core';
import { fullNameOf } from './calculation-order';
import { drawAgain, writeLook } from './file-field-look-file';
import { writeOptions } from './file-field-options-file';
import { writeScripts } from './file-field-scripts-file';
import { fieldOf, flagsOf, formDictOf } from './form-fields';
import { widgetLeaves, without } from './widget-leaves';
import type { BuiltFieldVisibility } from '../built-field';
import {
  FileFieldChanges,
  type FileFieldChange,
  type FileFieldPlaceId,
} from '../file-field-change';

/**
 * What writing a file's fields changed did: `count` places changed, `removed` places deleted, `lost` the places the
 * file holds no widget for, `drawn` the places drawn again in a look changed; `gone`, the full names of the fields
 * that left the form, no place of them left.
 */
export type FileFieldsWritten = {
  readonly count: number;
  readonly removed: number;
  readonly lost: number;
  readonly drawn: number;
  readonly gone: readonly string[];
};

/** The field flags read-only and required (ISO 32000-2, 12.7.4.1). */
const READ_ONLY = 1;
const REQUIRED = 2;
/** A widget's flags (ISO 32000-2, 12.5.3): not shown, printed, not shown on screen. */
const HIDDEN = 2;
const PRINT = 4;
const NO_VIEW = 32;
const VISIBILITY_FLAGS = HIDDEN | PRINT | NO_VIEW;
const WIDGET_FLAGS: Readonly<Record<BuiltFieldVisibility, number>> = {
  visible: PRINT,
  hidden: HIDDEN,
  'no-print': 0,
  'print-only': NO_VIEW | PRINT,
};
/** The widget a place names, in the file written; null where the object is no widget. */
function widgetOf(pdf: PDF, id: FileFieldPlaceId): PdfDict | null {
  const object = FileFieldChanges.objectNumber(id);
  const widget = object === null ? null : formDictOf(pdf, PdfRef.of(object, 0));
  return widget?.getName('Subtype')?.value === 'Widget' ? widget : null;
}

const withBit = (flags: number, bit: number, on: boolean | undefined): number =>
  on === undefined ? flags : on ? flags | bit : flags & ~bit;

/** One place's change onto its field and widget. */
function writeChange(pdf: PDF, widget: PdfDict, change: FileFieldChange): void {
  const field = fieldOf(pdf, widget);
  if (change.tooltip !== undefined) {
    if (change.tooltip === '') field.delete('TU');
    else field.set('TU', PdfString.fromString(change.tooltip));
  }
  if (change.readOnly !== undefined || change.required !== undefined) {
    const was = flagsOf(pdf, field);
    const flags = withBit(withBit(was, READ_ONLY, change.readOnly), REQUIRED, change.required);
    if (flags !== was) field.set('Ff', PdfNumber.of(flags));
  }
  // building-fields.md "Arranging fields": its box its widget's Rect, its appearance fitted to it.
  if (change.rect) widget.set('Rect', new PdfArray(change.rect.map((n) => PdfNumber.of(n))));
  if (change.visibility !== undefined) {
    const was = widget.getNumber('F')?.value ?? 0;
    widget.set('F', PdfNumber.of((was & ~VISIBILITY_FLAGS) | WIDGET_FLAGS[change.visibility]));
  }
}

/** A place deleted: off its page's `Annots`, and out of its field; whether its field left the form with it. */
function removePlace(pdf: PDF, id: FileFieldPlaceId, widget: PdfDict): boolean {
  const object = FileFieldChanges.objectNumber(id)!;
  const ref = PdfRef.of(object, 0);
  const onPage = formDictOf(pdf, widget.get('P'));
  const pages = onPage ? [onPage] : pdf.getPages().map((page) => page.dict);
  for (const page of pages) {
    const list = page.getArray('Annots', (each) => pdf.getObject(each));
    if (list && without(list, ref).length !== list.length)
      page.set('Annots', new PdfArray(without(list, ref)));
  }
  return widgetLeaves(pdf, ref, widget, { clearValue: false });
}

/**
 * Writes what was changed of the file's own fields (building-fields.md "A field of the file"), each by its place's
 * widget; null where nothing was. The lock is LiveDoc's own and never written.
 */
export function writeFileFieldChanges(
  pdf: PDF,
  changes: ReadonlyMap<FileFieldPlaceId, FileFieldChange>,
  removed: ReadonlySet<FileFieldPlaceId> = new Set(),
): FileFieldsWritten | null {
  if (changes.size === 0 && removed.size === 0) return null;
  let count = 0;
  let lost = 0;
  // building-fields.md "A field of the file": a place whose look, Options or Format changed is drawn again in it.
  const looked = new Set<number>();
  for (const [id, change] of changes) {
    // A place deleted takes no change.
    if (removed.has(id)) continue;
    const widget = widgetOf(pdf, id);
    if (!widget) {
      lost += 1;
      continue;
    }
    writeChange(pdf, widget, change);
    const lookWritten = writeLook(pdf, widget, change);
    const optionsWritten = writeOptions(pdf, widget, change);
    const object = FileFieldChanges.objectNumber(id)!;
    const { formatted } = writeScripts(pdf, widget, object, change);
    if (lookWritten || optionsWritten || formatted) looked.add(object);
    count += 1;
  }
  const gone: string[] = [];
  let taken = 0;
  for (const id of removed) {
    const widget = widgetOf(pdf, id);
    if (!widget) {
      lost += 1;
      continue;
    }
    const name = fullNameOf(pdf, widget);
    if (removePlace(pdf, id, widget) && name) gone.push(name);
    taken += 1;
  }
  return { count, removed: taken, lost, drawn: drawAgain(pdf, looked), gone };
}
