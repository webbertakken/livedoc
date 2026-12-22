// docs/specs/035-pdf-documents/editing-text.md "Boxes as objects": A box of the file's own: what a copy keeps of a box,
// as an added box holds it, and where it is put so that it stands where the box stood.
import { describe, expect, it } from 'vitest';
import { AddedTextBox, type AddedTextBoxEntry } from './added-text-box';
import { PDF_TEXT_ASCENT_EM, PDF_TEXT_DESCENT_EM } from './box-layout';
import { BoxPlace } from './box-place';
import type { TextBoxShape } from './text-box-shape';
import { TextBoxCopy, type CopiedLook } from './text-box-copy';

const SHAPE: TextBoxShape = {
  angle: 0,
  left: 100,
  width: 200,
  indent: 0,
  firstBaseline: 500,
  leading: 14.4,
  align: 'left',
  size: 12,
};
const plain: CopiedLook = {
  font: { family: 'Helvetica', bold: false, italic: false },
  face: 'sans',
  size: 12,
  colour: '#000000',
};
const looks = (own: Partial<CopiedLook> = {}) => new Map([[3, { ...plain, ...own }]]);
const words = [{ text: 'Copied words', look: 3 }];

const copyOf = (
  shape: Partial<TextBoxShape> = {},
  lines = 1,
  edit: Parameters<typeof TextBoxCopy.of>[0] = { text: words },
) => TextBoxCopy.of(edit, { shape: { ...SHAPE, ...shape }, lines, looks: looks() })!;

/** Where the copy's first line starts on the page and its angle, laid out as an added box is. */
function standing(entry: AddedTextBoxEntry) {
  const { at, size, width } = AddedTextBox.look(entry);
  const shape = BoxPlace.shape(
    { ...SHAPE, left: at.x, firstBaseline: at.y, width, size },
    { x: at.x + width / 2, y: at.y + ((PDF_TEXT_ASCENT_EM - PDF_TEXT_DESCENT_EM) * size) / 2 },
    entry.format,
  );
  return [shape.left, shape.firstBaseline, shape.angle, shape.width];
}

describe('what a copy keeps of a box', () => {
  it('keeps its place, turned or not', () => {
    expect(standing(copyOf())).toEqual([100, 500, 0, 200]);
    // In its own frame, turned back by its angle.
    const [left, baseline, angle, width] = standing(copyOf({ angle: 30 }));
    expect(left).toBeCloseTo(100, 3);
    expect(baseline).toBeCloseTo(500, 3);
    expect([angle, width]).toEqual([30, 200]);
    expect(copyOf({ angle: 270 }).format?.turn).toBe(-90);
  });

  it('keeps how it is aligned and how far apart its lines are', () => {
    expect(copyOf({ align: 'centre', leading: 21.6 }, 3).format).toEqual({
      align: 'centre',
      lineSpacing: 1.5,
    });
    // One line says nothing of its spacing.
    expect(copyOf({ leading: 21.6 }).format).toBeUndefined();
  });

  it('takes a person’s format over what was measured', () => {
    const format = { align: 'right', lineSpacing: 2, before: 4, after: 6, moveX: 9 } as const;
    // The move is in the shape already.
    expect(copyOf({ align: 'justified' }, 3, { text: words, format }).format).toEqual({
      align: 'right',
      lineSpacing: 2,
      before: 4,
      after: 6,
    });
  });

  it('is never narrower than an added box may be', () => {
    expect(copyOf({ width: 4 }).width).toBe(12);
  });

  it('is none without words, or with a look unread or past an added box’s sizes', () => {
    const shape = { shape: SHAPE, lines: 1 };
    expect(TextBoxCopy.of({ text: [] }, { ...shape, looks: looks() })).toBeNull();
    expect(
      TextBoxCopy.of({ text: [{ text: 'a', look: 8 }] }, { ...shape, looks: looks() }),
    ).toBeNull();
    expect(TextBoxCopy.of({ text: words }, { ...shape, looks: looks({ size: 500 }) })).toBeNull();
  });
});

describe('a copy made wider', () => {
  it('moves the side its lines end at', () => {
    expect(standing(TextBoxCopy.widened(copyOf(), 40))).toEqual([100, 500, 0, 240]);
    const of = (align: 'centre' | 'right') =>
      standing(TextBoxCopy.widened(copyOf({}, 1, { text: words, format: { align } }), 40));
    expect(of('right')).toEqual([60, 500, 0, 240]);
    expect(of('centre')).toEqual([80, 500, 0, 240]);
  });

  it('moves it along the way they run', () => {
    const [left, baseline, angle, width] = standing(TextBoxCopy.widened(copyOf({ angle: 90 }), 40));
    expect(left).toBeCloseTo(100, 3);
    expect(baseline).toBeCloseTo(500, 3);
    expect([angle, width]).toEqual([90, 240]);
  });
});
