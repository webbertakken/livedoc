// redaction-and-protection.md "A redaction mark": what a redaction mark holds, how it draws, how a press reaches it,
// and how it moves and resizes.
import { describe, expect, it } from 'vitest';
import { PDF_OVERLAY_TEXT_MAX_CHARS, PDF_REDACTION_OUTLINE_PT } from './limits';
import { Mark, MARK_KIND_LABELS, type Quad, type RedactionInput } from './mark';
import { MarkDrawing } from './mark-drawing';
import { MarkHit } from './mark-hit';
import { MarkPlace } from './mark-place';
import { MarkReshape } from './mark-reshape';
import { MarkWords } from './mark-words';
import { RedactionOverlayLayout } from './redaction-overlay';
import { RedactionLook } from './redaction-look';

const QUAD: Quad = [72, 716, 300, 716, 72, 700, 300, 700];
const input = (over: Partial<RedactionInput> = {}): RedactionInput => ({
  id: 'r1',
  page: 'p:4',
  quads: [QUAD],
  text: 'Ada Lovelace',
  colour: '#d93025',
  opacity: 1,
  author: 'Ada',
  createdAt: 1_795_000_000_000,
  ...RedactionLook.first(),
  ...over,
});

describe('a redaction mark', () => {
  it('is made over its quads with the text it will remove, a black fill and no overlay until chosen', () => {
    const mark = Mark.redaction(input());
    expect(mark).toEqual({ ...input(), kind: 'redaction', modifiedAt: 1_795_000_000_000 });
    expect(mark!.fill).toBe('#000000');
    expect(mark).not.toHaveProperty('overlay');
    expect(MARK_KIND_LABELS.redaction).toBe('Redaction');
  });

  it('reads back what it made, overlay and all, unchanged', () => {
    const overlay = {
      ...RedactionLook.overlay('Exemption 6')!,
      repeat: true as const,
      align: 'right' as const,
    };
    const mark = Mark.redaction(input({ overlay }));
    expect(Mark.parse(JSON.parse(JSON.stringify(mark)))).toEqual(mark);
    expect(overlay).toEqual({
      words: 'Exemption 6',
      size: 10,
      colour: '#ffffff',
      repeat: true,
      align: 'right',
    });
  });

  it('holds no fill as none, centre and once as nothing, and cuts overlay words past the most', () => {
    const mark = Mark.parse({
      ...input(),
      kind: 'redaction',
      modifiedAt: 1,
      fill: null,
      overlay: {
        words: 'x'.repeat(500),
        size: 10,
        colour: '#ffffff',
        align: 'centre',
        repeat: false,
      },
    });
    expect(mark).not.toHaveProperty('fill');
    expect(mark).toMatchObject({ overlay: { words: 'x'.repeat(PDF_OVERLAY_TEXT_MAX_CHARS) } });
    expect((mark as { overlay: object }).overlay).not.toHaveProperty('align');
    expect((mark as { overlay: object }).overlay).not.toHaveProperty('repeat');
  });

  it('refuses no quads, a fill that is no colour, and an overlay of no words, no size or an unknown alignment', () => {
    const overlay = RedactionLook.overlay('Withheld')!;
    expect(Mark.redaction(input({ quads: [] }))).toBeNull();
    expect(Mark.redaction(input({ fill: 'black' }))).toBeNull();
    for (const bad of [
      { ...overlay, words: '   ' },
      { ...overlay, size: 0 },
      { ...overlay, colour: 'white' },
      { ...overlay, align: 'justified' },
    ])
      expect(Mark.redaction(input({ overlay: bad as never }))).toBeNull();
    expect(RedactionLook.overlay('  ')).toBeNull();
  });

  it('draws an outline along each quad, and as applied each quad filled, nothing for no fill', () => {
    const mark = Mark.redaction(input())!;
    const drawing = MarkDrawing.of(mark);
    expect(drawing.fills).toEqual([]);
    expect(drawing.strokes).toEqual([
      {
        points: [
          { x: 72, y: 716 },
          { x: 300, y: 716 },
          { x: 300, y: 700 },
          { x: 72, y: 700 },
        ],
        width: PDF_REDACTION_OUTLINE_PT,
        round: false,
        closed: true,
      },
    ]);
    expect(MarkDrawing.applied(mark).fills).toEqual([drawing.strokes[0]!.points]);
    expect(MarkDrawing.applied({ quads: mark.quads }).fills).toEqual([]);
  });

  it('sets its overlay words in each quad’s bounds once applied, in its font; none without an overlay', () => {
    const turned: Quad = [80, 720, 72, 700, 300, 716, 292, 696];
    expect(Mark.quadBounds(turned)).toEqual([72, 696, 300, 720]);
    const overlay = { words: 'Exemption 6', size: 9, colour: '#ffffff', font: 'Lora' };
    const mark = Mark.redaction(
      input({ quads: [QUAD, Mark.quadOf([72, 600, 200, 640])], overlay }),
    )!;
    const words = MarkWords.applied(mark)!;
    expect(words.lines.map(({ text, x, y }) => ({ text, x, y }))).toEqual(
      [
        ...RedactionOverlayLayout.place([72, 700, 300, 716], mark.overlay!),
        ...RedactionOverlayLayout.place([72, 600, 200, 640], mark.overlay!),
      ].map(({ text, x, y }) => ({ text, x, y })),
    );
    expect(words).toMatchObject({ box: [72, 600, 300, 716], faces: 'embedded', font: 'Lora' });
    expect(words.lines.every((line) => line.size === 9 && !line.bold && !line.rtl)).toBe(true);
    expect(MarkWords.applied({ quads: [QUAD] })).toBeNull();
  });

  it('is reached anywhere inside its quads', () => {
    const mark = Mark.redaction(input())!;
    expect(MarkHit.at([mark], { x: 150, y: 708 }, 2)).toBe(mark);
    expect(MarkHit.at([mark], { x: 150, y: 690 }, 2)).toBeNull();
  });

  it('moves whole; over an area it is resized by its box, over text it is not', () => {
    const text = Mark.redaction(input({ quads: [QUAD, [72, 690, 200, 690, 72, 676, 200, 676]] }))!;
    expect(MarkPlace.isMovable(text)).toBe(true);
    expect(MarkPlace.moved(text, { x: 10, y: -5 })).toEqual({
      quads: [
        [82, 711, 310, 711, 82, 695, 310, 695],
        [82, 685, 210, 685, 82, 671, 210, 671],
      ],
    });
    expect(MarkReshape.handles(text)).toEqual([]);
    expect(MarkReshape.box(text)).toBeNull();
    const area = Mark.redaction(input({ quads: [Mark.quadOf([100, 200, 300, 400])], text: '' }))!;
    expect(Mark.isAreaRedaction(area)).toBe(true);
    expect(MarkReshape.handles(area)).toHaveLength(8);
    expect(MarkReshape.box(area)).toEqual([100, 200, 300, 400]);
    expect(MarkReshape.reboxed(area, [50, 60, 70, 80])).toEqual({
      quads: [[50, 80, 70, 80, 50, 60, 70, 60]],
    });
    const slanted = Mark.redaction(input({ quads: [[72, 716, 300, 720, 72, 700, 300, 704]] }))!;
    expect(Mark.isAreaRedaction(slanted)).toBe(false);
  });
});
