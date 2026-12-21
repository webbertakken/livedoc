// docs/specs/035-pdf-documents/redaction-and-protection.md "A redaction mark": the look when applied changed in
// Properties: fill or none, overlay words (emptied taking it away), font, size, colour, repeat and align, as one change;
// a file's own mark becomes LiveDoc's.
import { describe, expect, it } from 'vitest';
import {
  Mark,
  PageName,
  PdfLiveChanges,
  PDF_OVERLAY_TEXT_MAX_CHARS,
  PDF_REDACTION_OVERLAY_SIZE_PT,
  REDACTION_OVERLAY_COLOUR,
  RedactionLook,
  type RedactionMark,
} from '@livedoc/pdf-documents';
import {
  changeRedactionLook,
  lookPart,
  overlayAfter,
  overlaySizeTyped,
} from './pdf-redaction-look';

const NO_FILE = new Map<string, Mark>();

const redaction = (id = 'r'): RedactionMark =>
  Mark.redaction({
    id,
    page: PageName.ofObject(3),
    quads: [Mark.quadOf([72, 700, 200, 720])],
    text: 'Ada',
    colour: '#c0392b',
    opacity: 1,
    ...RedactionLook.first(),
    author: 'Ada',
    createdAt: 1,
  }) as RedactionMark;

function withMark() {
  const doc = PdfLiveChanges.load();
  PdfLiveChanges.addMark(doc, redaction());
  const read = () => PdfLiveChanges.mark(doc, 'r') as RedactionMark;
  return { doc, read };
}

describe('overlayAfter', () => {
  it('starts words on none in the first look, and empties take the overlay away', () => {
    expect(overlayAfter(undefined, { words: 'Exemption 6' })).toEqual({
      words: 'Exemption 6',
      size: PDF_REDACTION_OVERLAY_SIZE_PT,
      colour: REDACTION_OVERLAY_COLOUR,
    });
    const held = overlayAfter(undefined, { words: 'x' })!;
    expect(overlayAfter(held, { words: '   ' })).toBeNull();
    expect(overlayAfter(undefined, { words: '' })).toBeUndefined();
  });

  it('cuts words at their most', () => {
    const long = overlayAfter(undefined, { words: 'w'.repeat(PDF_OVERLAY_TEXT_MAX_CHARS + 9) })!;
    expect(long.words).toHaveLength(PDF_OVERLAY_TEXT_MAX_CHARS);
  });

  it('changes one look, the rest kept, defaults held as absent', () => {
    const held = overlayAfter(undefined, { words: 'x' })!;
    const moved = overlayAfter(held, { align: 'right' })!;
    expect(moved.align).toBe('right');
    expect(overlayAfter(moved, { align: 'centre' })).not.toHaveProperty('align');
    expect(overlayAfter(held, { repeat: true })).toMatchObject({ repeat: true });
    expect(overlayAfter({ ...held, repeat: true }, { repeat: false })).not.toHaveProperty('repeat');
    expect(overlayAfter(held, { font: 'Roboto' })).toMatchObject({ font: 'Roboto' });
    expect(overlayAfter({ ...held, font: 'Roboto' }, { font: null })).not.toHaveProperty('font');
    expect(overlayAfter(held, { colour: '#FF0000' })).toMatchObject({ colour: '#ff0000' });
    expect(overlayAfter(held, { size: 24 })).toMatchObject({ size: 24, words: 'x' });
  });

  it('changes nothing of no overlay but its words, and refuses a look out of bounds', () => {
    expect(overlayAfter(undefined, { size: 20 })).toBeUndefined();
    const held = overlayAfter(undefined, { words: 'x' })!;
    expect(overlayAfter(held, { size: 9999 })).toBeUndefined();
  });
});

describe('overlaySizeTyped', () => {
  it('takes whole points within a Text’s sizes', () => {
    expect(overlaySizeTyped(' 12 ')).toBe(12);
    expect(overlaySizeTyped('10,6')).toBe(11);
    expect(overlaySizeTyped('')).toBeNull();
    expect(overlaySizeTyped('2')).toBeNull();
    expect(overlaySizeTyped('500')).toBeNull();
    expect(overlaySizeTyped('big')).toBeNull();
  });
});

describe('changeRedactionLook', () => {
  it('sets a fill, takes it away for none, and changes nothing for the same', () => {
    const { doc, read } = withMark();
    expect(changeRedactionLook(doc, 'r', { fill: '#FFFFFF' }, 5, NO_FILE)).toBe(true);
    expect(read()).toMatchObject({ fill: '#ffffff', modifiedAt: 5 });
    expect(changeRedactionLook(doc, 'r', { fill: '#ffffff' }, 6, NO_FILE)).toBe(false);
    expect(changeRedactionLook(doc, 'r', { fill: null }, 7, NO_FILE)).toBe(true);
    expect(read()).not.toHaveProperty('fill');
  });

  it('gives overlay words, changes their look, and takes them away', () => {
    const { doc, read } = withMark();
    changeRedactionLook(doc, 'r', { overlay: { words: 'Exemption 6' } }, 2, NO_FILE);
    changeRedactionLook(doc, 'r', { overlay: { repeat: true } }, 3, NO_FILE);
    expect(read().overlay).toMatchObject({ words: 'Exemption 6', repeat: true });
    changeRedactionLook(doc, 'r', { overlay: { words: '' } }, 4, NO_FILE);
    expect(read()).not.toHaveProperty('overlay');
  });

  it('takes a file’s own redaction as LiveDoc’s in the same change', () => {
    const doc = PdfLiveChanges.load();
    const own = redaction('file-1');
    expect(changeRedactionLook(doc, 'file-1', { fill: null }, 2, new Map([[own.id, own]]))).toBe(
      true,
    );
    expect(PdfLiveChanges.mark(doc, 'file-1')).not.toHaveProperty('fill');
    expect(PdfLiveChanges.removed(doc).get('file-1')).toBe('mark');
  });

  it('changes no other mark', () => {
    const doc = PdfLiveChanges.load();
    expect(changeRedactionLook(doc, 'missing', { fill: null }, 2, NO_FILE)).toBe(false);
  });
});

describe('lookPart', () => {
  it('names the part changed', () => {
    expect(lookPart({ fill: null })).toBe('fill');
    expect(lookPart({ overlay: { size: 3 } })).toBe('size');
  });
});
