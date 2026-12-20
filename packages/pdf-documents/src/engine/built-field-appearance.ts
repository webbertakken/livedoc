// A built field's Look in the file (docs/specs/035-pdf-documents/building-fields.md "In the file"): the options the
// writer's makers take, so they write the box's `MK` `BC`, `BG` and `R`, its `BS` `W` and the field's `DA` and draw
// every appearance with them; and, for the fields the writer has no maker for (a picture field, a button, a signature
// field), those keys and an appearance drawn here: fill, border, and a button's words.
import {
  PdfArray,
  PdfDict,
  PdfName,
  PdfNumber,
  PdfStream,
  PdfString,
  degrees,
  rgb,
  type Color,
  type PDF,
  type PdfRef,
} from '@libpdf/core';
import { BuiltFields, type BuiltField } from '../built-field';
import { BUILT_FIELD_NO_COLOUR, type BuiltFieldLook } from '../built-field-look';

/** The parts of a `#rrggbb` colour, each 0 to 1. */
const partsOf = (colour: string): [number, number, number] => [
  parseInt(colour.slice(1, 3), 16) / 255,
  parseInt(colour.slice(3, 5), 16) / 255,
  parseInt(colour.slice(5, 7), 16) / 255,
];

const colourOf = (colour: string): Color => rgb(...partsOf(colour));

/** A colour's parts as content operands, rounded to three places. */
const operands = (colour: string): string =>
  partsOf(colour)
    .map((part) => Number(part.toFixed(3)))
    .join(' ');

/** (default) The size words take where the look says Auto: what fits the box's height, at most 12 points. */
const autoSize = (height: number): number => Math.max(4, Math.min(12, height * 0.6));

/** The options the writer's makers take for a field's look; its border none, no border colour and a width of 0. */
export function makerStyleOf(field: BuiltField) {
  const look = BuiltFields.look(field);
  return {
    fontSize: look.fontSize,
    color: colourOf(look.textColour),
    ...(look.border === BUILT_FIELD_NO_COLOUR
      ? { borderWidth: 0 }
      : { borderColor: colourOf(look.border), borderWidth: look.lineWidth }),
    ...(look.fill === BUILT_FIELD_NO_COLOUR ? {} : { backgroundColor: colourOf(look.fill) }),
    ...(look.rotation === 0 ? {} : { rotate: degrees(look.rotation) }),
  };
}

/** The appearance's matrix for a rotation, as a reader draws a rotated box (ISO 32000-2, 12.5.6.19 `R`). */
function matrixOf(rotation: BuiltFieldLook['rotation'], width: number, height: number) {
  switch (rotation) {
    case 90:
      return [0, 1, -1, 0, height, 0];
    case 180:
      return [-1, 0, 0, -1, width, height];
    case 270:
      return [0, -1, 1, 0, 0, width];
    default:
      return null;
  }
}

/** The widget keys of a look for a field drawn here: `MK` `BC`, `BG` and `R`, `BS` `W`, and its words' `DA`. */
export function ownLookKeys(field: BuiltField): Record<string, PdfDict | PdfString> {
  const look = BuiltFields.look(field);
  const mk: Record<string, PdfArray | PdfNumber> = {};
  if (look.border !== BUILT_FIELD_NO_COLOUR)
    mk.BC = new PdfArray(partsOf(look.border).map((n) => PdfNumber.of(n)));
  if (look.fill !== BUILT_FIELD_NO_COLOUR)
    mk.BG = new PdfArray(partsOf(look.fill).map((n) => PdfNumber.of(n)));
  if (look.rotation !== 0) mk.R = PdfNumber.of(look.rotation);
  return {
    MK: PdfDict.of(mk),
    BS: PdfDict.of({
      W: PdfNumber.of(look.border === BUILT_FIELD_NO_COLOUR ? 0 : look.lineWidth),
      S: PdfName.of('S'),
    }),
    DA: PdfString.fromString(`/Helv ${look.fontSize} Tf ${operands(look.textColour)} rg`),
  };
}

/** The appearance of a field drawn here: its fill, its border, and its words, all in its look, rotated as it says. */
export function ownAppearance(pdf: PDF, field: BuiltField, words = ''): PdfRef {
  const look = BuiltFields.look(field);
  const [left, bottom, right, top] = field.rect;
  const turned = look.rotation === 90 || look.rotation === 270;
  // The box as its content is laid out: its sides swapped where it is turned a quarter.
  const width = turned ? top - bottom : right - left;
  const height = turned ? right - left : top - bottom;
  const lines: string[] = [];
  if (look.fill !== BUILT_FIELD_NO_COLOUR)
    lines.push(`q ${operands(look.fill)} rg 0 0 ${width} ${height} re f Q`);
  if (look.border !== BUILT_FIELD_NO_COLOUR) {
    const line = look.lineWidth;
    const half = line / 2;
    lines.push(
      `q ${operands(look.border)} RG ${line} w ${half} ${half} ${width - line} ${height - line} re S Q`,
    );
  }
  if (words) {
    const size = look.fontSize === 0 ? autoSize(height) : look.fontSize;
    const escaped = words.replace(/[\\()]/g, (c) => `\\${c}`);
    lines.push(
      `BT /Helv ${size} Tf ${operands(look.textColour)} rg 4 ${(height - size) / 2 + 2} Td (${escaped}) Tj ET`,
    );
  }
  const matrix = matrixOf(look.rotation, width, height);
  const stream = PdfStream.fromDict(
    {
      Type: PdfName.of('XObject'),
      Subtype: PdfName.of('Form'),
      BBox: new PdfArray([0, 0, width, height].map((n) => PdfNumber.of(n))),
      ...(matrix ? { Matrix: new PdfArray(matrix.map((n) => PdfNumber.of(n))) } : {}),
      ...(words
        ? {
            Resources: PdfDict.of({
              Font: PdfDict.of({
                Helv: PdfDict.of({
                  Type: PdfName.of('Font'),
                  Subtype: PdfName.of('Type1'),
                  BaseFont: PdfName.of('Helvetica'),
                }),
              }),
            }),
          }
        : {}),
    },
    new TextEncoder().encode(lines.join('\n')),
  );
  return pdf.register(stream);
}
