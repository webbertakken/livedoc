// A file's own field's Format, Validate and Calculate, in the file (docs/specs/035-pdf-documents/building-fields.md "A
// field of the file": Written onto its own keys): each chosen goes into the field's `AA` `F` and `K`, `V` or `C` as the
// calls Acrobat's dialogs write, in place of the file's; None takes those keys away, and `AA` where nothing is left in
// it; its other actions are kept. A field calculated now joins the end of the form's `CO`; one calculated no more
// leaves it.
import { PdfArray, PdfDict, PdfName, PdfRef, PdfString, type PDF } from '@libpdf/core';
import { BuiltFieldCalculations } from '../built-field-calculation';
import { BuiltFieldFormats, type FormatScripts } from '../built-field-format';
import type { FileFieldChange } from '../file-field-change';
import { fieldOf, formDictOf, SCRIPT_KEYS } from './form-fields';

const javaScript = (script: string): PdfDict =>
  PdfDict.of({ S: PdfName.of('JavaScript'), JS: PdfString.fromString(script) });

/** The format and keystroke calls a change writes; null for None; undefined where it changes neither. */
function formatScriptsOf(change: FileFieldChange): FormatScripts | null | undefined {
  if (change.format !== undefined) return change.format && BuiltFieldFormats.scripts(change.format);
  return change.datePattern === undefined
    ? undefined
    : BuiltFieldFormats.dateScripts(change.datePattern);
}

/** The field a widget shows, by reference: the widget's own where it carries the name, else its parent's. */
function fieldRefOf(widget: PdfDict, objectNumber: number): PdfRef | null {
  if (widget.has('T')) return PdfRef.of(objectNumber, 0);
  const parent = widget.get('Parent');
  return parent instanceof PdfRef ? parent : null;
}

/** The field `ref` put at the end of the form's calculation order, where it is not in it; or taken out of it. */
function calculationOrder(pdf: PDF, ref: PdfRef, calculated: boolean): void {
  const form = formDictOf(pdf, pdf.getCatalog().get('AcroForm'));
  if (!form) return;
  const listed = form.get('CO');
  const order = listed instanceof PdfRef ? pdf.getObject(listed) : listed;
  const refs = order instanceof PdfArray ? order.toArray() : [];
  const at = refs.findIndex(
    (each) => each instanceof PdfRef && each.objectNumber === ref.objectNumber,
  );
  if (calculated && at < 0) form.set('CO', new PdfArray([...refs, ref]));
  if (!calculated && at >= 0) {
    const left = refs.filter((_, n) => n !== at);
    if (left.length === 0) form.delete('CO');
    else form.set('CO', new PdfArray(left));
  }
}

/**
 * One place's Format, Validate and Calculate onto its field's `AA` (building-fields.md "A field of the file"): whether
 * it had any, and whether its format changed, so the place is drawn again.
 */
export function writeScripts(
  pdf: PDF,
  widget: PdfDict,
  objectNumber: number,
  change: FileFieldChange,
): { readonly written: boolean; readonly formatted: boolean } {
  const formats = formatScriptsOf(change);
  if (formats === undefined && change.range === undefined && change.calculation === undefined)
    return { written: false, formatted: false };
  const field = fieldOf(pdf, widget);
  const held = formDictOf(pdf, field.get('AA'));
  const actions = held ?? new PdfDict();
  const put = (key: string, script: string | null) => {
    if (script === null) actions.delete(key);
    else actions.set(key, javaScript(script));
  };
  if (formats !== undefined) {
    put(SCRIPT_KEYS.format, formats?.format ?? null);
    put(SCRIPT_KEYS.keystroke, formats?.keystroke ?? null);
  }
  if (change.range !== undefined)
    put(SCRIPT_KEYS.validate, change.range && BuiltFieldCalculations.rangeScript(change.range));
  if (change.calculation !== undefined) {
    put(
      SCRIPT_KEYS.calculate,
      change.calculation && BuiltFieldCalculations.calculationScript(change.calculation),
    );
    const ref = fieldRefOf(widget, objectNumber);
    if (ref) calculationOrder(pdf, ref, change.calculation !== null);
  }
  if (actions.size === 0) field.delete('AA');
  else if (!held) field.set('AA', actions);
  return { written: true, formatted: formats !== undefined };
}
