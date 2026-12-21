// A built field's Look in the file (docs/specs/035-pdf-documents/building-fields.md "In the file"): the options the
// writer's makers take, so they write the box's `MK` `BC`, `BG` and `R`, its `BS` `W` and `S` and the field's `DA`
// and draw every appearance with them; and, for the fields the writer has no maker for (a picture field, a button, a
// signature field), those keys and an appearance drawn here: fill, border, and a button's words.
import {
  PdfArray,
  PdfDict,
  PdfName,
  PdfNumber,
  PdfStream,
  PdfString,
  degrees,
  type BorderStyleType,
  type PDF,
  type PdfRef,
} from '@libpdf/core';
import { BuiltFields, type BuiltField } from '../built-field';
import {
  BUILT_FIELD_NO_COLOUR,
  type BuiltFieldBorderStyle,
  BUILT_FIELD_FONT_RESOURCES,
  type BuiltFieldLook,
} from '../built-field-look';
import { BUILT_FIELD_DASH, borderLines, borderPadding } from './built-field-border';
import { colourOf, colourOperands, colourParts } from './built-field-colour';
import { defaultAppearanceOf } from './built-field-font';

/** (default) The size words take where the look says Auto: what fits the box's height, at most 12 points. */
const autoSize = (height: number): number => Math.max(4, Math.min(12, height * 0.6));

/** A border style as the writer's makers name it. */
const MAKER_STYLES: Readonly<Record<BuiltFieldBorderStyle, BorderStyleType>> = {
  solid: 'solid',
  dashed: 'dashed',
  bevelled: 'beveled',
  inset: 'inset',
  underline: 'underline',
};

/** A border style's `BS` `S` (ISO 32000-2, 12.5.4). */
const STYLE_NAMES: Readonly<Record<BuiltFieldBorderStyle, string>> = {
  solid: 'S',
  dashed: 'D',
  bevelled: 'B',
  inset: 'I',
  underline: 'U',
};

/** The options the writer's makers take for a field's look; its border none, no border colour and a width of 0. */
export function makerStyleOf(field: BuiltField) {
  const look = BuiltFields.look(field);
  return {
    fontSize: look.fontSize,
    color: colourOf(look.textColour),
    ...(look.border === BUILT_FIELD_NO_COLOUR
      ? { borderWidth: 0 }
      : {
          borderColor: colourOf(look.border),
          borderWidth: look.lineWidth,
          borderStyle: MAKER_STYLES[look.borderStyle],
        }),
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

/** A look's `BS`: its width (0 with no border), its style, and a dashed border's dash. */
function borderStyleOf(look: BuiltFieldLook): PdfDict {
  const none = look.border === BUILT_FIELD_NO_COLOUR;
  return PdfDict.of({
    W: PdfNumber.of(none ? 0 : look.lineWidth),
    S: PdfName.of(STYLE_NAMES[none ? 'solid' : look.borderStyle]),
    ...(!none && look.borderStyle === 'dashed'
      ? { D: PdfArray.of(PdfNumber.of(BUILT_FIELD_DASH)) }
      : {}),
  });
}

/**
 * The widget keys of a look for a field drawn here: `MK` `BC`, `BG` and `R` beside the `MK` entries given (a
 * button's caption, a picture field's icon layout), `BS` `W` and `S`, and its words' `DA`.
 */
export function ownLookKeys(
  field: BuiltField,
  marks: Record<string, PdfNumber | PdfString> = {},
): Record<string, PdfDict | PdfString> {
  const look = BuiltFields.look(field);
  const mk: Record<string, PdfArray | PdfNumber | PdfString> = { ...marks };
  if (look.border !== BUILT_FIELD_NO_COLOUR)
    mk.BC = new PdfArray(colourParts(look.border).map((n) => PdfNumber.of(n)));
  if (look.fill !== BUILT_FIELD_NO_COLOUR)
    mk.BG = new PdfArray(colourParts(look.fill).map((n) => PdfNumber.of(n)));
  if (look.rotation !== 0) mk.R = PdfNumber.of(look.rotation);
  return {
    MK: PdfDict.of(mk),
    BS: borderStyleOf(look),
    DA: PdfString.fromString(defaultAppearanceOf(look)),
  };
}

/**
 * The appearance of a field drawn here: its fill, its border in its style, and its words in its font (the form's
 * `DR` font given), all in its look, rotated as it says.
 */
export function ownAppearance(
  pdf: PDF,
  field: BuiltField,
  words?: { readonly text: string; readonly font: PdfRef | PdfDict },
): PdfRef {
  const look = BuiltFields.look(field);
  const [left, bottom, right, top] = field.rect;
  const turned = look.rotation === 90 || look.rotation === 270;
  // The box as its content is laid out: its sides swapped where it is turned a quarter.
  const width = turned ? top - bottom : right - left;
  const height = turned ? right - left : top - bottom;
  const lines: string[] = [];
  if (look.fill !== BUILT_FIELD_NO_COLOUR)
    lines.push(`q ${colourOperands(look.fill)} rg 0 0 ${width} ${height} re f Q`);
  lines.push(...borderLines(look, width, height));
  const name = BUILT_FIELD_FONT_RESOURCES[look.font];
  if (words) {
    const size = look.fontSize === 0 ? autoSize(height) : look.fontSize;
    const escaped = words.text.replace(/[\\()]/g, (c) => `\\${c}`);
    lines.push(
      `BT /${name} ${size} Tf ${colourOperands(look.textColour)} rg ${borderPadding(look) + 3} ` +
        `${(height - size) / 2 + 2} Td (${escaped}) Tj ET`,
    );
  }
  const matrix = matrixOf(look.rotation, width, height);
  const stream = PdfStream.fromDict(
    {
      Type: PdfName.of('XObject'),
      Subtype: PdfName.of('Form'),
      BBox: new PdfArray([0, 0, width, height].map((n) => PdfNumber.of(n))),
      ...(matrix ? { Matrix: new PdfArray(matrix.map((n) => PdfNumber.of(n))) } : {}),
      ...(words ? { Resources: PdfDict.of({ Font: PdfDict.of({ [name]: words.font }) }) } : {}),
    },
    new TextEncoder().encode(lines.join('\n')),
  );
  return pdf.register(stream);
}
