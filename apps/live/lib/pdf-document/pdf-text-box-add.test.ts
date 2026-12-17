import { describe, expect, it } from 'vitest';
import {
  PDF_TEXT_BOX_MIN_WIDTH_PT,
  PDF_TEXT_BOX_NEW_WIDTH_PT,
  type PageMatrix,
} from '@livedoc/pdf-documents';
import { addedLookOf } from './pdf-text-box-add';

// editing-text.md "Boxes as objects": a drag with the Text box tool sets a new box's left side and width, its first
// line's top where the drag starts; a press makes one PDF_TEXT_BOX_NEW_WIDTH_PT wide; 12 points, the Default font.

const MATRIX: PageMatrix = [1, 0, 0, -1, 0, 792];

describe('a text box added by a drag', () => {
  it('takes its left side and width from the drag, its first line’s top where it starts', () => {
    expect(addedLookOf(MATRIX, { x: 300, y: 100 }, { x: 100, y: 140 }, true, 'Lora')).toEqual({
      at: { x: 100, y: 692 - 0.8 * 12 },
      width: 200,
      size: 12,
      font: 'Lora',
    });
  });

  it('is never narrower than its least width', () => {
    expect(addedLookOf(MATRIX, { x: 100, y: 100 }, { x: 103, y: 100 }, true, 'Arimo')?.width).toBe(
      PDF_TEXT_BOX_MIN_WIDTH_PT,
    );
  });

  it('is its usual width from a press', () => {
    const look = addedLookOf(MATRIX, { x: 100, y: 100 }, { x: 101, y: 100 }, false, 'Arimo');
    expect(look?.width).toBe(PDF_TEXT_BOX_NEW_WIDTH_PT);
    expect(look?.at.x).toBe(100);
  });

  it('is none where the page cannot be reached', () => {
    expect(
      addedLookOf([0, 0, 0, 0, 0, 0], { x: 1, y: 1 }, { x: 2, y: 2 }, true, 'Arimo'),
    ).toBeNull();
  });
});
