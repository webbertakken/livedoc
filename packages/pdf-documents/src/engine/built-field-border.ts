// A built field's border as its own appearance draws it (docs/specs/035-pdf-documents/building-fields.md
// "Properties": Look), for the fields the writer has no maker for: solid, dashed 3 on 3 off, the bottom side alone
// for an underline, and the band inside a bevelled or inset border, as wide as the border. The writer's makers draw
// the same from the widget's `MK` and `BS` (patches/@libpdf__core@0.5.3.patch).
import { BUILT_FIELD_NO_COLOUR, type BuiltFieldLook } from '../built-field-look';
import { colourOperands, colourParts } from './built-field-colour';

/** (default) A dashed border's dash: 3 points on, 3 off, as Acrobat's. */
export const BUILT_FIELD_DASH = 3;

/** (default) The band's colours by style, as Acrobat draws them: grey parts where the fill gives none. */
const GREY = 0.5;
const LIGHT_GREY = 0.75;

const isBanded = (look: BuiltFieldLook): boolean =>
  look.border !== BUILT_FIELD_NO_COLOUR &&
  (look.borderStyle === 'bevelled' || look.borderStyle === 'inset');

/** The room words keep from the box's edge: past the border, and past a band. */
export const borderPadding = (look: BuiltFieldLook): number =>
  look.border === BUILT_FIELD_NO_COLOUR
    ? 1
    : Math.max(1, look.lineWidth * (isBanded(look) ? 2 : 1));

const grey = (part: number): string => `${part} ${part} ${part}`;

/** The band's light and dark sides: top and left, bottom and right. */
function bandColours(look: BuiltFieldLook): [string, string] {
  if (look.borderStyle === 'inset') return [grey(GREY), grey(LIGHT_GREY)];
  const dark =
    look.fill === BUILT_FIELD_NO_COLOUR
      ? grey(GREY)
      : colourParts(look.fill)
          .map((part) => Number((part / 2).toFixed(3)))
          .join(' ');
  return [grey(1), dark];
}

/** The content drawing a look's border in a box of that size; none where it has no border. */
export function borderLines(look: BuiltFieldLook, width: number, height: number): string[] {
  if (look.border === BUILT_FIELD_NO_COLOUR) return [];
  const line = look.lineWidth;
  const half = line / 2;
  const stroke = `${colourOperands(look.border)} RG ${line} w`;
  const lines = [
    look.borderStyle === 'underline'
      ? `q ${stroke} 0 ${half} m ${width} ${half} l S Q`
      : `q ${stroke}${look.borderStyle === 'dashed' ? ` [${BUILT_FIELD_DASH}] 0 d` : ''} ${half} ${half} ${width - line} ${height - line} re S Q`,
  ];
  if (!isBanded(look)) return lines;
  const [light, dark] = bandColours(look);
  const outer = line;
  const inner = line * 2;
  lines.push(
    `q ${light} rg ${outer} ${outer} m ${outer} ${height - outer} l ${width - outer} ${height - outer} l ` +
      `${width - inner} ${height - inner} l ${inner} ${height - inner} l ${inner} ${inner} l h f ` +
      `${dark} rg ${width - outer} ${height - outer} m ${width - outer} ${outer} l ${outer} ${outer} l ` +
      `${inner} ${inner} l ${width - inner} ${inner} l ${width - inner} ${height - inner} l h f Q`,
  );
  return lines;
}
