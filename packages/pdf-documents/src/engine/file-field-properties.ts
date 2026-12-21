// A file's own fields' looks, Options and scripts, read with the writer (docs/specs/035-pdf-documents/building-fields.md
// "A field of the file": Look, Options, Format, Validate and Calculate): each place's widget's `MK` `BC`, `BG`, `R`
// and `CA`, its `BS` (or its `Border`), and the `DA` that holds for it, its own, its field's or a field's above or the
// form's, with the base name of the `DR` font that `DA` names; its field's type, `Q`, `DV`, `Ff`, `MaxLen` and `Opt`,
// each its own or the nearest above; its field's scripts of `AA` `K`, `F`, `V` and `C`, as text. The reader reads
// none of these as keys; the writer reads the stored file, by each widget's object number.
import { PdfArray, PdfDict, PdfName, PdfNumber, PdfRef, PdfString, type PDF } from '@libpdf/core';
import { FileFieldChanges, type FileFieldPlaceId } from '../file-field-change';
import type { PdfFieldType } from '../file-field';
import { FileFieldLooks, type FileFieldLookKeys } from '../file-field-look';
import {
  FileFieldOptions,
  type FileFieldOptionKeys,
  type FileFieldProperties,
} from '../file-field-options';
import { PDF_MAX_FIELDS } from '../limits';
import { FileFieldBehaviours } from '../file-field-behaviour';
import { fieldOf, fieldScriptsOf, fieldValue, formDictOf, onStateOf } from './form-fields';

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
  const da = fieldValue(pdf, widget, 'DA') ?? form?.get('DA');
  return da instanceof PdfString ? da.asString() : undefined;
}

/** The radio flag and the push button flag of a button field (ISO 32000-2, 12.7.5.2.1). */
const RADIO = 1 << 15;
const PUSH = 1 << 16;

/** A field's type by its `FT` and flags; null where LiveDoc knows none. */
function typeOf(ft: unknown, ff: number): PdfFieldType | null {
  const name = ft instanceof PdfName ? ft.value : null;
  if (name === 'Tx') return 'text';
  if (name === 'Ch') return (ff & (1 << 17)) !== 0 ? 'dropdown' : 'list';
  if (name === 'Btn')
    return (ff & PUSH) !== 0 ? 'button' : (ff & RADIO) !== 0 ? 'radio' : 'tick-box';
  return name === 'Sig' ? 'signature' : null;
}

export const textOf = (value: unknown): string | undefined =>
  value instanceof PdfString
    ? value.asString()
    : value instanceof PdfName
      ? value.value
      : undefined;

/** `Opt`: each a shown name, or a stored value and its shown name. */
export function optOf(value: unknown): FileFieldOptionKeys['opt'] {
  if (!(value instanceof PdfArray)) return undefined;
  return value.toArray().flatMap((each): (string | readonly [string, string])[] => {
    const one = textOf(each);
    if (one !== undefined) return [one];
    if (!(each instanceof PdfArray) || each.length < 2) return [];
    const [stored, shown] = [textOf(each.at(0)), textOf(each.at(1))];
    return stored !== undefined && shown !== undefined ? [[stored, shown] as const] : [];
  });
}

/** A widget's field's Options keys, as the file holds them. */
function optionKeysOf(pdf: PDF, widget: PdfDict, form: PdfDict, ff: number): FileFieldOptionKeys {
  const q = fieldValue(pdf, widget, 'Q') ?? form.get('Q');
  const dv = textOf(fieldValue(pdf, widget, 'DV'));
  const maxLen = fieldValue(pdf, widget, 'MaxLen');
  const ca = textOf(formDictOf(pdf, widget.get('MK'))?.get('CA'));
  const opt = optOf(fieldValue(pdf, widget, 'Opt'));
  const onState = onStateOf(pdf, widget);
  return {
    ff,
    ...(q instanceof PdfNumber ? { q: q.value } : {}),
    ...(dv === undefined ? {} : { dv }),
    ...(maxLen instanceof PdfNumber ? { maxLen: maxLen.value } : {}),
    ...(ca === undefined ? {} : { ca }),
    ...(opt ? { opt } : {}),
    ...(onState === undefined ? {} : { onState }),
  };
}

/** The base name of the form's `DR` font a `DA` names; undefined where the form holds none of that name. */
function baseFontOf(pdf: PDF, form: PdfDict | null, da: string | undefined): string | undefined {
  const name = /\/([^\s/]+)\s+[-+.\d]+\s+Tf/.exec(da ?? '')?.[1];
  const fonts = formDictOf(pdf, formDictOf(pdf, form?.get('DR'))?.get('Font'));
  const font = name ? formDictOf(pdf, fonts?.get(name)) : null;
  const base = font?.get('BaseFont');
  return base instanceof PdfName ? base.value : undefined;
}

/** A widget's look keys, as the file holds them. */
function keysOf(pdf: PDF, widget: PdfDict, form: PdfDict | null): FileFieldLookKeys {
  const mk = formDictOf(pdf, widget.get('MK'));
  const bs = formDictOf(pdf, widget.get('BS'));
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

/** Each place of the file's fields' look and Options, by its widget's object name; at most PDF_MAX_FIELDS. */
export function readFileFieldProperties(
  pdf: PDF | null,
): ReadonlyMap<FileFieldPlaceId, FileFieldProperties> {
  const looks = new Map<FileFieldPlaceId, FileFieldProperties>();
  if (!pdf) return looks;
  const form = formDictOf(pdf, pdf.getCatalog().get('AcroForm'));
  if (!form) return looks;
  for (const page of pdf.getPages()) {
    const annots = page.dict.get('Annots');
    const list = annots instanceof PdfRef ? pdf.getObject(annots) : annots;
    if (!(list instanceof PdfArray)) continue;
    for (let n = 0; n < list.length && looks.size < PDF_MAX_FIELDS; n += 1) {
      const entry = list.at(n);
      if (!(entry instanceof PdfRef)) continue;
      const widget = formDictOf(pdf, entry);
      if (widget?.getName('Subtype')?.value !== 'Widget') continue;
      const flags = fieldValue(pdf, widget, 'Ff');
      const ff = flags instanceof PdfNumber ? flags.value : 0;
      const type = typeOf(fieldValue(pdf, widget, 'FT'), ff) ?? 'text';
      const look = FileFieldLooks.read(keysOf(pdf, widget, form));
      const read = FileFieldOptions.read(type, optionKeysOf(pdf, widget, form, ff));
      const scripts = FileFieldBehaviours.read(fieldScriptsOf(pdf, fieldOf(pdf, widget)));
      looks.set(FileFieldChanges.idOf(entry.objectNumber), {
        look: look.look,
        scripts,
        options: read.options,
        choices: read.choices,
        theFiles: { ...look.theFiles, ...read.theFiles, ...scripts.theFiles },
      });
    }
  }
  return looks;
}
