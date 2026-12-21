import { describe, expect, it } from 'vitest';
import type { BlobKey } from '@livedoc/document';
import { AddedPicture } from './added-picture';
import type { AddedShapeEntry } from './added-shape';
import type { StampPicture } from './custom-stamp';
import type { BuiltField } from './built-field';
import { Mark } from './mark';
import { MarkClipboard } from './mark-clipboard';
import { PDF_CLIPBOARD_MAX_CHARS, PDF_PASTE_OFFSET_PT } from './limits';
import {
  base64Of,
  bytesOfBase64,
  ObjectClipboard,
  PDF_CLIPBOARD_KIND,
  type ObjectClip,
} from './object-clipboard';

// objects.md "Arranging": Copy, Paste, Where a paste lands, What travels, A copy too large to leave its window, What a
// paste refuses; building-fields.md "Arranging fields": Copy and paste.

const KEY = 'a'.repeat(64) as BlobKey;
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const PICTURE: StampPicture = { key: KEY, type: 'png', width: 20, height: 10 };
const LETTER = [0, 0, 612, 792] as const;
const DOWN = { x: 1, y: -1 };

const picture = { ...AddedPicture.of(PICTURE, [100, 100, 200, 150], 'A chart'), turn: 90 };
const shape: AddedShapeEntry = {
  kind: 'shape',
  shape: 'line',
  points: [10, 50, 60, 80],
  closed: false,
  stroke: '#ff0000',
  lineWidth: 2,
};
const clip: ObjectClip = {
  id: 'copy-1',
  source: { tab: 'tab-1', page: 2 },
  cut: false,
  objects: [picture, shape],
  marks: [],
  boxes: [],
  fields: [],
  pictures: new Map([[KEY, PNG]]),
};

describe('the clipboard text', () => {
  it('reads back as the copy it was written from', () => {
    const { text, inWindow } = ObjectClipboard.text(clip);
    expect(inWindow).toBe(false);
    expect(ObjectClipboard.read(text)).toEqual({ kind: 'clip', clip });
  });

  it('is a marker naming the copy past PDF_CLIPBOARD_MAX_CHARS', () => {
    const large = new Uint8Array(PDF_CLIPBOARD_MAX_CHARS);
    large.set(PNG);
    const { text, inWindow } = ObjectClipboard.text({ ...clip, pictures: new Map([[KEY, large]]) });
    expect(inWindow).toBe(true);
    expect(text.length).toBeLessThan(200);
    expect(ObjectClipboard.read(text)).toEqual({ kind: 'marker', id: 'copy-1' });
  });

  it.each([
    ['nothing', ''],
    ['ordinary text', 'Hello'],
    ['another app’s JSON', '{"kind":"other"}'],
    ['broken JSON', `{"kind":"${PDF_CLIPBOARD_KIND}"`],
  ])('is none of ours: %s', (_, text) => {
    expect(ObjectClipboard.read(text)).toBeNull();
  });

  const envelope = (change: Record<string, unknown>) =>
    JSON.stringify({ ...JSON.parse(ObjectClipboard.text(clip).text), ...change });

  it('of a later version is refused whole', () => {
    expect(ObjectClipboard.read(envelope({ version: 2 }))).toBeNull();
  });

  it('with no source is refused whole', () => {
    expect(ObjectClipboard.read(envelope({ source: { tab: 'tab-1', page: -1 } }))).toBeNull();
  });

  it('leaves out an object that is no added picture or shape', () => {
    const read = ObjectClipboard.read(envelope({ objects: [{ kind: 'link' }, shape] }));
    expect(read?.kind === 'clip' && read.clip.objects).toEqual([shape]);
  });

  it('leaves out a picture whose bytes are missing or no PNG', () => {
    const none = ObjectClipboard.read(envelope({ pictures: {} }));
    expect(none?.kind === 'clip' && none.clip.objects).toEqual([shape]);
    const gif = ObjectClipboard.read(
      envelope({ pictures: { [KEY]: base64Of(new Uint8Array([0x47, 0x49])) } }),
    );
    expect(gif?.kind === 'clip' && gif.clip.pictures.size).toBe(0);
  });

  it('holding no object is none of ours', () => {
    expect(ObjectClipboard.read(envelope({ objects: [] }))).toBeNull();
  });

  it('keeps only the entries’ own properties', () => {
    const read = ObjectClipboard.read(envelope({ objects: [{ ...shape, who: 'someone' }] }));
    expect(read?.kind === 'clip' && read.clip.objects).toEqual([shape]);
  });
});

describe('marks on the clipboard', () => {
  const mark = Mark.parse({
    id: 'm1',
    page: 'p:1',
    kind: 'rectangle',
    rect: [10, 10, 50, 40],
    width: 2,
    colour: '#d93025',
    opacity: 1,
    author: 'Ada',
    authorKey: 'ada-key',
    locked: true,
    order: 3,
    createdAt: 1,
    modifiedAt: 1,
  })!;
  const stamp = Mark.parse({
    ...mark,
    id: 'm2',
    kind: 'stamp',
    stamp: 'custom-0b5c6f3e-1f0a-4c2b-9d1e-2a3b4c5d6e7f',
    lines: ['Logo'],
    picture: PICTURE,
  })!;

  it('travel without who made them, their lock or their order, a custom stamp with its picture', () => {
    const marked = {
      ...clip,
      objects: [],
      marks: [MarkClipboard.travelling(mark), MarkClipboard.travelling(stamp)],
    };
    const read = ObjectClipboard.read(ObjectClipboard.text(marked).text);
    expect(read?.kind === 'clip' && read.clip.marks.map(({ id }) => id)).toEqual(['m1', 'm2']);
    expect(read?.kind === 'clip' && read.clip.marks[0]).not.toHaveProperty('authorKey');
    expect(read?.kind === 'clip' && read.clip.marks[0]).toMatchObject({ author: '' });
    expect(read?.kind === 'clip' && read.clip.marks[0]).not.toHaveProperty('locked');
  });

  it('leave out a custom stamp whose picture did not travel, and a mark a copy never takes', () => {
    const highlight = { ...mark, kind: 'highlight', quads: [[0, 0, 1, 0, 0, 1, 1, 1]], text: 'x' };
    const envelope = JSON.parse(ObjectClipboard.text({ ...clip, objects: [] }).text);
    const read = ObjectClipboard.read(
      JSON.stringify({ ...envelope, objects: [], marks: [highlight, stamp, mark], pictures: {} }),
    );
    expect(read?.kind === 'clip' && read.clip.marks.map(({ id }) => id)).toEqual(['m1']);
  });
});

describe('base64', () => {
  it('carries bytes there and back', () => {
    const bytes = new Uint8Array(70_000).map((_, at) => at % 256);
    expect(bytesOfBase64(base64Of(bytes))).toEqual(bytes);
  });

  it('is none where it is no base64', () => {
    expect(bytesOfBase64('*')).toBeNull();
  });
});

describe('where a paste lands', () => {
  it('is a step on from its source on its own page, in its own document', () => {
    expect(ObjectClipboard.steps(clip, 'tab-1', 2, 0)).toBe(1);
    expect(ObjectClipboard.steps(clip, 'tab-1', 2, 1)).toBe(2);
  });

  it('is its source’s place on another page, in another document, or after a Cut', () => {
    expect(ObjectClipboard.steps(clip, 'tab-1', 3, 0)).toBe(0);
    expect(ObjectClipboard.steps(clip, 'tab-2', 2, 0)).toBe(0);
    expect(ObjectClipboard.steps({ ...clip, cut: true }, 'tab-1', 2, 0)).toBe(0);
    expect(ObjectClipboard.steps({ ...clip, cut: true }, 'tab-1', 2, 1)).toBe(1);
  });

  it('moves each object right and down by PDF_PASTE_OFFSET_PT a step', () => {
    const [moved, line] = ObjectClipboard.landed([picture, shape], 2, DOWN, LETTER);
    expect(moved).toMatchObject({
      moveX: 2 * PDF_PASTE_OFFSET_PT,
      moveY: -2 * PDF_PASTE_OFFSET_PT,
      turn: 90,
    });
    expect(moved).toMatchObject({ box: picture.box, alt: 'A chart' });
    expect(line).toMatchObject({ points: shape.points, moveX: 20, moveY: -20 });
  });

  it('follows the page’s way down, whatever its length', () => {
    const [moved] = ObjectClipboard.landed([shape], 1, { x: 0, y: 5 }, LETTER);
    expect(moved!).toMatchObject({ moveY: expect.closeTo(PDF_PASTE_OFFSET_PT * Math.SQRT2, 6) });
    expect(moved!.moveX ?? 0).toBeCloseTo(0, 9);
  });

  it('is held on the page, never sized', () => {
    const [moved] = ObjectClipboard.landed([shape], 0, DOWN, [20, 0, 612, 792]);
    expect(moved).toMatchObject({ moveX: 10 });
    expect(moved).not.toHaveProperty('scaleX');
  });

  it('holds what is larger than the page to its left and top', () => {
    const wide = { ...shape, points: [0, 0, 700, 900] };
    const [moved] = ObjectClipboard.landed([wide], 0, DOWN, LETTER);
    expect(moved).toMatchObject({ moveY: -108 });
    expect(moved!.moveX ?? 0).toBe(0);
  });

  it('takes away a place the move leaves the object’s own', () => {
    const [moved] = ObjectClipboard.landed([{ ...shape, moveX: -10, moveY: 10 }], 1, DOWN, LETTER);
    expect(moved).not.toHaveProperty('moveX');
    expect(moved).not.toHaveProperty('moveY');
  });

  it('reckons the box around an object as it stands', () => {
    expect(ObjectClipboard.box({ ...shape, moveX: 5 })).toEqual([15, 50, 65, 80]);
  });
});

describe('fields on the clipboard', () => {
  const FIELD: BuiltField = {
    type: 'dropdown',
    name: 'Country',
    page: 'p:4',
    rect: [72, 600, 216, 622],
    added: 1,
    options: ['NL', 'BE'],
    tooltip: 'Where you live',
  };

  it('travel as their entries hold them, alone a copy of ours', () => {
    const fields: ObjectClip = { ...clip, objects: [], pictures: new Map(), fields: [FIELD] };
    expect(ObjectClipboard.read(ObjectClipboard.text(fields).text)).toEqual({
      kind: 'clip',
      clip: fields,
    });
  });

  it('leave out an entry that is no field', () => {
    const text = ObjectClipboard.text({ ...clip, fields: [FIELD] }).text.replace(
      '"type":"dropdown"',
      '"type":"slider"',
    );
    const read = ObjectClipboard.read(text);
    expect(read?.kind === 'clip' && read.clip.fields).toEqual([]);
  });

  it('land moved as objects do, held on the page, never sized', () => {
    const step = PDF_PASTE_OFFSET_PT;
    const [moved] = ObjectClipboard.landedFields([FIELD], 1, DOWN, LETTER);
    expect(moved?.rect).toEqual([72 + step, 600 - step, 216 + step, 622 - step]);
    // At the page's foot: moved right a step, held up.
    const [held] = ObjectClipboard.landedFields(
      [{ ...FIELD, rect: [72, 0, 216, 22] }],
      1,
      DOWN,
      LETTER,
    );
    expect(held?.rect).toEqual([72 + step, 0, 216 + step, 22]);
    expect(ObjectClipboard.landedFields([], 1, DOWN, LETTER)).toEqual([]);
  });
});
