// signing.md "Choosing the place": a drag draws the box; a press, or a drag narrower or lower than
// PDF_CERTIFICATE_BOX_MIN_PT, places a box of PDF_CERTIFICATE_BOX_WIDTH_PT by PDF_CERTIFICATE_BOX_HEIGHT_PT centred on
// it, held to the page; a press inside an empty signature field the file shows takes that field; a signed one is not.
import { describe, expect, it } from 'vitest';
import { FieldBehaviour, type PageField } from '@livedoc/pdf-documents';
import { draggedPlace, pressedBox, pressedPlace } from './certificate-place';

const PAGE = [0, 0, 612, 792] as const;
const field = (name: string, signed: boolean): PageField => ({
  name,
  type: 'signature',
  rect: [72, 72, 272, 122],
  value: '',
  on: null,
  onValue: '',
  options: [],
  label: '',
  readOnly: false,
  required: false,
  hidden: false,
  multiline: false,
  comb: false,
  maxLength: 0,
  password: false,
  signed,
  severalChoices: false,
  ownValue: false,
  behaviour: FieldBehaviour.none(),
});

describe('choosing a visible signature’s place', () => {
  it('places a box of its natural size centred on a press, held to the page', () => {
    expect(pressedBox({ x: 300, y: 400 }, PAGE)).toEqual([210, 373, 390, 427]);
    expect(pressedBox({ x: 10, y: 790 }, PAGE)).toEqual([0, 738, 180, 792]);
    expect(pressedBox({ x: 50, y: 20 }, [0, 0, 100, 40])).toEqual([0, 0, 100, 40]);
  });

  it('takes an empty signature field a press lands in, never a signed one', () => {
    expect(pressedPlace(0, { x: 100, y: 100 }, PAGE, [field('Approval', false)])).toEqual({
      kind: 'field',
      name: 'Approval',
    });
    expect(pressedPlace(2, { x: 100, y: 100 }, PAGE, [field('Approval', true)])).toEqual({
      kind: 'box',
      page: 2,
      rect: [10, 73, 190, 127],
    });
  });

  it('takes a box drawn, and a drag too small to be one as a press where it began', () => {
    expect(draggedPlace(1, [100, 100, 300, 160], { x: 100, y: 160 }, PAGE, [])).toEqual({
      kind: 'box',
      page: 1,
      rect: [100, 100, 300, 160],
    });
    expect(draggedPlace(1, [100, 100, 300, 120], { x: 300, y: 400 }, PAGE, [])).toEqual({
      kind: 'box',
      page: 1,
      rect: [210, 373, 390, 427],
    });
  });
});
