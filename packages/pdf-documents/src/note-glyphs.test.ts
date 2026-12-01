// marks.md "Kinds", "Changing a mark" (a Note's glyph), "In the file" (its `Name`): every glyph is drawn inside the
// Note's box, its body in the Note's colour and its lines in the ink, a line a twentieth of its side.
import { describe, expect, it } from 'vitest';
import { Mark, NOTE_GLYPHS, type NoteMark } from './mark';
import { MarkDrawing } from './mark-drawing';
import { MarkHit } from './mark-hit';
import { NOTE_FILE_NAMES, NOTE_INK, noteDrawing } from './note-glyphs';

const note = (glyph?: NoteMark['glyph']): NoteMark =>
  Mark.note({
    id: 'n1',
    page: 'p:4',
    rect: [100, 600, 140, 640],
    colour: '#fdf1a9',
    opacity: 1,
    author: 'Ada',
    createdAt: 1,
    ...(glyph ? { glyph } : {}),
  })!;

describe('noteDrawing', () => {
  it.each(NOTE_GLYPHS)('draws %s inside its box, filled in its colour, outlined', (glyph) => {
    const drawn = noteDrawing({ ...note(), glyph: glyph === 'comment' ? undefined : glyph });
    const points = [drawn.fill.points, ...drawn.strokes.map((s) => s.points)].flat();
    for (const { x, y } of points) {
      expect(x).toBeGreaterThanOrEqual(100);
      expect(x).toBeLessThanOrEqual(140);
      expect(y).toBeGreaterThanOrEqual(600);
      expect(y).toBeLessThanOrEqual(640);
    }
    expect(drawn.fill.colour).toBe('#fdf1a9');
    expect(drawn.strokes[0]).toMatchObject({ points: drawn.fill.points, closed: true, width: 2 });
    expect(drawn.strokes.length).toBeGreaterThan(1);
  });

  it('draws each glyph differently, Comment for none', () => {
    const lines = NOTE_GLYPHS.map((glyph) =>
      JSON.stringify(noteDrawing({ ...note(), glyph: glyph === 'comment' ? undefined : glyph })),
    );
    expect(new Set(lines).size).toBe(NOTE_GLYPHS.length);
    expect(JSON.stringify(noteDrawing(note()))).toBe(lines[0]);
  });

  it('is a mark drawing of its lines in the ink', () => {
    expect(MarkDrawing.of(note('key'))).toMatchObject({ fills: [], ink: NOTE_INK });
  });

  it('names each glyph as the standard does', () => {
    expect(NOTE_GLYPHS.map((glyph) => NOTE_FILE_NAMES[glyph])).toEqual([
      'Comment',
      'Note',
      'Help',
      'Key',
      'Insert',
      'Paragraph',
      'NewParagraph',
    ]);
  });
});

describe('a press on a Note', () => {
  it('reaches it anywhere in its box, and nowhere past it', () => {
    expect(MarkHit.at([note()], { x: 120, y: 620 }, 2)?.id).toBe('n1');
    expect(MarkHit.at([note()], { x: 150, y: 620 }, 2)).toBeNull();
  });
});
