// Picture fields through the writer (docs/specs/035-pdf-documents/fields.md "Picture fields", "In the file"): which
// push buttons ask for a picture, and a picture written as such a button's face. The bake writes the face into the
// file; the engine writes it into a copy it draws the pages from, so every reader shows what the bake will write.
import {
  PdfArray,
  PdfDict,
  PdfName,
  PdfNumber,
  PdfRef,
  PdfStream,
  PdfString,
  type PDF,
  type PdfObject,
} from '@libpdf/core';
import type { FieldPicture } from '../field-value';
import { PDF_FIELD_SCRIPT_MAX_CHARS, PDF_MAX_FIELDS } from '../limits';

// The layouts of a button's `MK` `TP` that show its icon: alone, or with its caption beside, above or over it.
const ICON_SHOWN_MIN = 1;
const ICON_SHOWN_MAX = 6;
// The call a script makes to ask for a picture, as Acrobat's Image field writes it; read as text, never run.
const ASKS_FOR_PICTURE = /\bbuttonImportIcon\s*\(/;
// The names an appearance gives the picture's form and the image within it.
const ICON = 'Icon';
const IMAGE = 'Image';

const resolved = (pdf: PDF, value: PdfObject | undefined): PdfObject | undefined =>
  value instanceof PdfRef ? (pdf.getObject(value) ?? undefined) : value;

/** A script's text, a string or a stream, read to one past the longest LiveDoc reads. */
function scriptOf(pdf: PDF, action: PdfObject | undefined): string {
  const dict = resolved(pdf, action);
  if (!(dict instanceof PdfDict) || dict.getName('S')?.value !== 'JavaScript') return '';
  const script = resolved(pdf, dict.get('JS'));
  const text =
    script instanceof PdfString
      ? script.asString()
      : script instanceof PdfStream
        ? new TextDecoder().decode(script.getDecodedData())
        : '';
  return text.slice(0, PDF_FIELD_SCRIPT_MAX_CHARS + 1);
}

/** Whether a widget asks for a picture: its layout shows the icon, and its action or mouse-up action asks for one. */
function asksForPicture(pdf: PDF, widget: PdfDict, field: PdfDict): boolean {
  const layout = resolved(pdf, widget.getDict('MK')?.get('TP'));
  const shown =
    layout instanceof PdfNumber && layout.value >= ICON_SHOWN_MIN && layout.value <= ICON_SHOWN_MAX;
  if (!shown) return false;
  return [widget, field].some((dict) => {
    const mouseUp = resolved(pdf, dict.get('AA'));
    return [dict.get('A'), mouseUp instanceof PdfDict ? mouseUp.get('U') : undefined].some(
      (action) => ASKS_FOR_PICTURE.test(scriptOf(pdf, action)),
    );
  });
}

/** The full names of the file's picture fields (fields.md "Picture fields"): push buttons that ask for their icon. */
export function pictureFieldsOf(pdf: PDF | null): ReadonlySet<string> {
  const names = new Set<string>();
  const buttons = pdf?.getForm()?.getButtons() ?? [];
  for (const button of buttons.slice(0, PDF_MAX_FIELDS)) {
    const field = button.acroField();
    if (button.getWidgets().some((widget) => asksForPicture(pdf!, widget.dict, field)))
      names.add(button.name);
  }
  return names;
}

type Size = { readonly width: number; readonly height: number };

/**
 * Where a picture of `picture` pixels is drawn in a box of `box` points: whole, as large as the box allows, its
 * shape kept and centred, as Acrobat fits an icon by default.
 */
export function fittedIn(box: Size, picture: Size): { x: number; y: number; scale: number } {
  const scale = Math.min(box.width / picture.width, box.height / picture.height);
  return {
    scale,
    x: (box.width - picture.width * scale) / 2,
    y: (box.height - picture.height * scale) / 2,
  };
}

const numbers = (...values: number[]): PdfArray =>
  new PdfArray(values.map((value) => PdfNumber.of(value)));

/** A number as an appearance writes it: at most four decimals, no trailing zeros. */
const written = (n: number): string => String(Math.round(n * 10_000) / 10_000);

/**
 * Writes `picture` (its bytes `bytes`) as the face of the picture field `name` in each of its places: an appearance
 * drawing the icon fitted in the place's box, and `MK` `I` naming the icon. With no picture, an empty face and no
 * icon. False where the file has no such picture field, or the writer refuses the picture.
 */
export function placePicture(
  pdf: PDF,
  name: string,
  picture: FieldPicture | null,
  bytes: Uint8Array | null,
): boolean {
  const button = pdf
    .getForm()
    ?.getButtons()
    .find((each) => each.name === name);
  if (!button || !pictureFieldsOf(pdf).has(name)) return false;
  let icon: PdfRef | null = null;
  if (picture) {
    if (!bytes) return false;
    try {
      const image = picture.type === 'jpeg' ? pdf.embedJpeg(bytes) : pdf.embedPng(bytes);
      icon = pdf.register(
        PdfStream.fromDict(
          {
            Type: PdfName.of('XObject'),
            Subtype: PdfName.of('Form'),
            BBox: numbers(0, 0, picture.width, picture.height),
            Resources: PdfDict.of({ XObject: PdfDict.of({ [IMAGE]: image.ref }) }),
          },
          new TextEncoder().encode(
            `q ${picture.width} 0 0 ${picture.height} 0 0 cm /${IMAGE} Do Q`,
          ),
        ),
      );
    } catch {
      return false;
    }
  }
  for (const widget of button.getWidgets()) {
    const box = { width: widget.width, height: widget.height };
    const fit = picture ? fittedIn(box, picture) : null;
    const content = fit
      ? `q ${written(fit.scale)} 0 0 ${written(fit.scale)} ${written(fit.x)} ${written(fit.y)} cm /${ICON} Do Q`
      : '';
    widget.setNormalAppearance(
      PdfStream.fromDict(
        {
          Type: PdfName.of('XObject'),
          Subtype: PdfName.of('Form'),
          BBox: numbers(0, 0, box.width, box.height),
          Resources: icon ? PdfDict.of({ XObject: PdfDict.of({ [ICON]: icon }) }) : new PdfDict(),
        },
        new TextEncoder().encode(content),
      ),
    );
    const look = resolved(pdf, widget.dict.get('MK'));
    const mk = look instanceof PdfDict ? look : new PdfDict();
    if (icon) mk.set('I', icon);
    else mk.delete('I');
    widget.dict.set('MK', mk);
  }
  return true;
}
