// A text box of the file's own as a copy takes it (docs/specs/035-pdf-documents/editing-text.md "Boxes as objects": A
// box of the file's own): an added box, since the file's font is its own subset and stays with it. Its words keep the
// size, colour, weight and slant each has on the page, in the LiveDoc font nearest its own; the box its alignment,
// line spacing, width, direction and place. Pure: what the page says of it is read by the engine.
import {
  AddedTextBox,
  type AddedTextBoxEntry,
  type AddedTextBoxLook,
  type AddedTextBoxRun,
} from './added-text-box';
import { BoxFaces, type FileFontName } from './box-faces';
import { PDF_TEXT_ASCENT_EM, PDF_TEXT_DESCENT_EM } from './box-layout';
import type { BoxText } from './box-text';
import type { PagePoint, TextBoxEdit } from './engine-contract';
import type { ClipboardTextBox } from './text-box-clipboard';
import { outOfFrame } from './text-fragment';
import {
  BoxFormat,
  PDF_TEXT_BOX_MIN_WIDTH_PT,
  PDF_TEXT_BOX_PLACE_MAX_PT,
  RunFormat,
} from './text-format';
import type { TextFace } from './text-look';
import { PDF_TEXT_SINGLE_LEADING, type TextBoxShape } from './text-box-shape';
import { turnedPoint } from './turn-geometry';

/** The look of a fragment as the page draws it: its font by its name and kind, its size in points, its colour. */
export type CopiedLook = {
  readonly font: FileFontName;
  readonly face: TextFace;
  readonly size: number;
  /** `#rrggbb`. */
  readonly colour: string;
};

/** What the page says of a box a copy takes: its shape as it stands, how many lines it has, and each look in it. */
export type TextBoxStanding = {
  readonly shape: TextBoxShape;
  readonly lines: number;
  readonly looks: ReadonlyMap<number, CopiedLook>;
};

/** A box of the file's own as copied, and the family it is set in where that is not the file's own. */
export type CopiedTextBox = { readonly box: ClipboardTextBox; readonly font: string | null };

/** (default) Room past its words a one-line copy is given where its font sets it longer, in points. Safe: 0.1 to 2. */
export const PDF_TEXT_BOX_COPY_ROOM_PT = 0.5;

/** An added box's own colour: a run in it holds none. */
const OWN_COLOUR = '#000000';

/** The look most of the words are in: the box's own, as few runs as may be holding a format over it. */
function mostLook(text: BoxText): number | null {
  const counts = new Map<number, number>();
  for (const { text: words, look } of text)
    counts.set(look, (counts.get(look) ?? 0) + words.length);
  return [...counts].toSorted(([, a], [, b]) => b - a)[0]?.[0] ?? null;
}

/** From where a box's first line starts to the middle of that line: what an added box turns about. */
const toMiddle = (width: number, size: number): PagePoint => ({
  x: width / 2,
  y: ((PDF_TEXT_ASCENT_EM - PDF_TEXT_DESCENT_EM) * size) / 2,
});

/** Where an added box is put so that, turned about its middle by `turn`, its first line starts at `start`. */
function placedAt(start: PagePoint, width: number, size: number, turn: number): PagePoint {
  const half = toMiddle(width, size);
  const middle = turnedPoint({ x: start.x + half.x, y: start.y + half.y }, start, turn);
  return { x: middle.x - half.x, y: middle.y - half.y };
}

/** How far apart a box's lines are, a multiple of single to a thousandth. */
const spacingOf = ({ leading, size }: TextBoxShape): number =>
  Math.round((leading / (size * PDF_TEXT_SINGLE_LEADING)) * 1000) / 1000;

/** A run as an added box holds it: what it changes of the box's own look, as the page or a person set it. */
function runOf(
  { text, format }: Pick<BoxText[number], 'text' | 'format'>,
  look: CopiedLook,
  own: Pick<AddedTextBoxLook, 'size' | 'font'>,
): AddedTextBoxRun {
  const font = format?.font
    ? BoxFaces.nearest(format.font, look.face)
    : BoxFaces.nearest(look.font.family, look.face);
  const size = format?.size ?? look.size;
  const colour = format?.colour ?? look.colour;
  const kept = RunFormat.patch(format, {
    size: size === own.size ? null : size,
    colour: colour === OWN_COLOUR ? null : colour,
    font: font === own.font ? null : font,
    bold: (format?.bold ?? look.font.bold) || null,
    italic: (format?.italic ?? look.font.italic) || null,
  });
  return kept ? { text, format: kept } : { text };
}

export const TextBoxCopy = {
  /**
   * The added box a copy of `edit`'s box is, the box standing as `standing` says; null where it has no words, a look
   * was not read, or it is past an added box's limits.
   */
  of: (
    { text, format }: Pick<TextBoxEdit, 'text' | 'format'>,
    { shape, lines, looks }: TextBoxStanding,
  ): AddedTextBoxEntry | null => {
    const most = mostLook(text);
    const look = most === null ? undefined : looks.get(most);
    if (!look || text.some((run) => !looks.has(run.look))) return null;
    const own = { size: look.size, font: BoxFaces.nearest(look.font.family, look.face) };
    const turn = BoxFormat.normalTurn(shape.angle);
    const start = outOfFrame({ x: shape.left, y: shape.firstBaseline }, shape.angle);
    const box = BoxFormat.patch(undefined, {
      align: format?.align ?? (shape.align === 'left' ? null : shape.align),
      lineSpacing:
        format?.lineSpacing ??
        // A box of one line says nothing of how its lines are spaced.
        (lines > 1 ? spacingOf(shape) : null),
      before: format?.before,
      after: format?.after,
      fallback: format?.fallback,
      turn,
    });
    const width = Math.min(
      Math.max(shape.width, PDF_TEXT_BOX_MIN_WIDTH_PT),
      PDF_TEXT_BOX_PLACE_MAX_PT,
    );
    const at = placedAt(start, width, own.size, turn);
    return AddedTextBox.parse({
      kind: 'added',
      at: [at.x, at.y],
      width,
      size: own.size,
      font: own.font,
      runs: text.map((run) => runOf(run, looks.get(run.look)!, own)),
      ...(box ? { format: box } : {}),
    });
  },

  /** The copy `by` points wider, along the way its lines run: its right side moved, as it is aligned both, or its left. */
  widened: (entry: AddedTextBoxEntry, by: number): AddedTextBoxEntry => {
    const { turn = 0, align } = entry.format ?? {};
    const { at, size } = AddedTextBox.look(entry);
    const half = toMiddle(entry.width, size);
    const before = align === 'right' ? by : align === 'centre' ? by / 2 : 0;
    // Where its first line starts on the page, and starts once wider: turned about its middle as it stands.
    const start = turnedPoint(
      { x: at.x - before, y: at.y },
      { x: at.x + half.x, y: at.y + half.y },
      turn,
    );
    const width = entry.width + by;
    const placed = placedAt(start, width, size, turn);
    return { ...entry, at: [placed.x, placed.y], width };
  },
} as const;
