// A file's own field's Look, in the file (docs/specs/035-pdf-documents/building-fields.md "A field of the file":
// Look, Written onto its own keys): each place's widget's `MK` `BC`, `BG` and `R`, its `BS` `W`, `S` and a dashed
// border's `D`, its `Border` taken away; the words' font, size and colour into the field's `DA`, and the widget's where
// it holds its own, the rest of the `DA` kept; a face the form's `DR` lacks added. Each place whose look changed is
// then drawn again by the writer from those keys, holding its value; a read-only field too.
import { PdfArray, PdfBool, PdfDict, PdfName, PdfNumber, PdfString, type PDF } from '@libpdf/core';
import {
  BUILT_FIELD_FONT_RESOURCES,
  BUILT_FIELD_LOOK_KEYS,
  BUILT_FIELD_NO_COLOUR,
  type BuiltFieldBorderStyle,
} from '../built-field-look';
import type { FileFieldChange } from '../file-field-change';
import { BUILT_FIELD_DASH } from './built-field-border';
import { colourOperands, colourParts } from './built-field-colour';
import { fontResource } from './built-field-font';
import { FieldBehaviour } from '../field-scripts';
import { fieldOf, fieldScriptsOf, fieldValue, formDictOf } from './form-fields';

/** A border style's `BS` `S` (ISO 32000-2, 12.5.4). */
const STYLE_NAMES: Readonly<Record<BuiltFieldBorderStyle, string>> = {
  solid: 'S',
  dashed: 'D',
  bevelled: 'B',
  inset: 'I',
  underline: 'U',
};

/** The field flag read-only (ISO 32000-2, 12.7.4.1). */
const READ_ONLY = 1;

/** A widget's own dictionary under `key`, made where it holds none. */
function ownDict(pdf: PDF, widget: PdfDict, key: 'MK' | 'BS'): PdfDict {
  const held = formDictOf(pdf, widget.get(key));
  if (held) return held;
  const made = new PdfDict();
  widget.set(key, made);
  return made;
}

const colourArray = (colour: string) =>
  new PdfArray(colourParts(colour).map((n) => PdfNumber.of(n)));

/** Whether a change holds any Look key. */
export const changesLook = (change: FileFieldChange): boolean =>
  BUILT_FIELD_LOOK_KEYS.some((key) => change[key] !== undefined);

/** The `DA` that holds for a dictionary: its own or the nearest above, else the form's. */
function daOf(pdf: PDF, dict: PdfDict): string {
  const da =
    fieldValue(pdf, dict, 'DA') ?? formDictOf(pdf, pdf.getCatalog().get('AcroForm'))?.get('DA');
  return da instanceof PdfString ? da.asString() : '/Helv 0 Tf 0 g';
}

/**
 * A `DA` with its font, size and colour as changed, each part not changed kept, every other operator kept in place;
 * the font and size written together as one `Tf`.
 */
export function changedDa(
  da: string,
  change: { readonly font?: string; readonly size?: number; readonly colour?: string },
): string {
  const tokens = da.trim().split(/\s+/).filter(Boolean);
  let name: string | undefined;
  let size: string | undefined;
  const kept: string[] = [];
  let colour: string | undefined;
  for (let at = 0; at < tokens.length; at += 1) {
    const token = tokens[at]!;
    const count = token === 'g' ? 1 : token === 'rg' ? 3 : token === 'k' ? 4 : 0;
    if (token === 'Tf' && kept.length >= 2) {
      size = kept.pop();
      name = kept.pop()?.slice(1);
    } else if (count > 0 && kept.length >= count) {
      colour = [...kept.splice(kept.length - count, count), token].join(' ');
    } else kept.push(token);
  }
  const font = `/${change.font ?? name ?? 'Helv'} ${change.size ?? size ?? 0} Tf`;
  const ink = change.colour ? `${colourOperands(change.colour)} rg` : (colour ?? '0 g');
  return [font, ...kept, ink].join(' ');
}

/** One place's Look onto its widget and its field; whether it had any. */
export function writeLook(pdf: PDF, widget: PdfDict, change: FileFieldChange): boolean {
  if (!changesLook(change)) return false;
  const { border, fill, rotation, lineWidth, borderStyle, font, fontSize, textColour } = change;
  if (border !== undefined || fill !== undefined || rotation !== undefined) {
    const mk = ownDict(pdf, widget, 'MK');
    if (border !== undefined)
      if (border === BUILT_FIELD_NO_COLOUR) mk.delete('BC');
      else mk.set('BC', colourArray(border));
    if (fill !== undefined)
      if (fill === BUILT_FIELD_NO_COLOUR) mk.delete('BG');
      else mk.set('BG', colourArray(fill));
    if (rotation !== undefined)
      if (rotation === 0) mk.delete('R');
      else mk.set('R', PdfNumber.of(rotation));
  }
  if (lineWidth !== undefined || borderStyle !== undefined) {
    const bs = ownDict(pdf, widget, 'BS');
    if (lineWidth !== undefined) bs.set('W', PdfNumber.of(lineWidth));
    if (borderStyle !== undefined) {
      bs.set('S', PdfName.of(STYLE_NAMES[borderStyle]));
      if (borderStyle === 'dashed') bs.set('D', PdfArray.of(PdfNumber.of(BUILT_FIELD_DASH)));
      else bs.delete('D');
    }
    // A widget's `BS` stands over its `Border` (ISO 32000-2, 12.5.2).
    widget.delete('Border');
  }
  if (font !== undefined || fontSize !== undefined || textColour !== undefined) {
    const form = pdf.getOrCreateForm();
    if (font !== undefined) fontResource(pdf, form, font);
    const words = {
      ...(font === undefined ? {} : { font: BUILT_FIELD_FONT_RESOURCES[font] }),
      ...(fontSize === undefined ? {} : { size: fontSize }),
      ...(textColour === undefined ? {} : { colour: textColour }),
    };
    const field = fieldOf(pdf, widget);
    field.set('DA', PdfString.fromString(changedDa(daOf(pdf, field), words)));
    if (field !== widget && widget.get('DA') instanceof PdfString)
      widget.set('DA', PdfString.fromString(changedDa(daOf(pdf, widget), words)));
  }
  return true;
}

/**
 * Draws again each place named, by its widget's object number, from its keys as they now stand, holding its value: a
 * text field's old appearance taken first, so none of its old look is read back; a tick box's and a radio button's
 * states keep their names; a read-only field drawn as any; a text field's value shown in its format, the value held
 * kept as typed (building-fields.md "A field of the file": Format). The form's `NeedAppearances` is kept as it was.
 * Answers how many places were drawn.
 */
export function drawAgain(pdf: PDF, objects: ReadonlySet<number>): number {
  if (objects.size === 0) return 0;
  const form = pdf.getForm();
  if (!form) return 0;
  const acroForm = form.acroForm();
  const formDict = formDictOf(pdf, pdf.getCatalog().get('AcroForm'));
  const needed = formDict?.get('NeedAppearances');
  const readOnly: { dict: PdfDict; own: PdfNumber | null }[] = [];
  // Each formatted value drawn as its format shows it, and put back once drawn.
  const typed: { dict: PdfDict; value: PdfString }[] = [];
  let drawn = 0;
  for (const field of acroForm.getFields()) {
    const widgets = field.getWidgets().filter(({ ref }) => ref && objects.has(ref.objectNumber));
    if (widgets.length === 0) continue;
    for (const { dict } of widgets) {
      // A text field's look is read back from its old appearance where it has one.
      if (field.type === 'text') formDictOf(pdf, dict.get('AP'))?.delete('N');
      formDictOf(pdf, dict.get('AP'))?.delete('D');
    }
    if (field.type === 'text') {
      const dict = field.acroField();
      const value = fieldValue(pdf, dict, 'V');
      const held = value instanceof PdfString ? value.asString() : '';
      const shown =
        held === ''
          ? held
          : FieldBehaviour.shown(FieldBehaviour.read(fieldScriptsOf(pdf, dict)), held);
      if (shown !== held && value instanceof PdfString) {
        typed.push({ dict, value });
        dict.set('V', PdfString.fromString(shown));
      }
    }
    // The writer draws no read-only field: its flag is lifted while it is drawn, and put back.
    if (field.isReadOnly()) {
      const dict = field.acroField();
      const own = dict.getNumber('Ff') ?? null;
      readOnly.push({ dict, own });
      dict.set('Ff', PdfNumber.of(field.flags & ~READ_ONLY));
    }
    field.needsAppearanceUpdate = true;
    drawn += widgets.length;
  }
  acroForm.updateAppearances({ forceRegenerate: true });
  for (const { dict, value } of typed) dict.set('V', value);
  for (const { dict, own } of readOnly)
    if (own) dict.set('Ff', own);
    else dict.delete('Ff');
  if (needed instanceof PdfBool) formDict?.set('NeedAppearances', needed);
  return drawn;
}
