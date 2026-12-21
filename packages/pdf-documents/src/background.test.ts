// docs/specs/035-pdf-documents/document-tools.md "A background"; live-editing-and-storage.md: a background entry.
import type { BlobKey } from '@livedoc/document';
import { describe, expect, it } from 'vitest';
import {
  BACKGROUND_OTHERS,
  Background,
  type BackgroundColour,
  type BackgroundPlacing,
  type BackgroundSet,
} from './background';
import { pdfDigest } from './digest';
import { PDF_BACKGROUND_DEFAULT_COLOUR } from './limits';
import { PdfLiveChanges } from './live-changes';
import { PdfChange } from './pdf-change';

type ColourSet = BackgroundColour & BackgroundPlacing;

const KEY = 'e'.repeat(64) as BlobKey;
const colour = (over: Partial<ColourSet> = {}): ColourSet => ({
  ...Background.defaults(),
  added: 1,
  ...over,
});
const { colour: _, ...placing } = colour();
const page: BackgroundSet = {
  ...placing,
  file: KEY,
  index: 0,
  name: 'paper.pdf',
  scale: { percent: 100 },
};

describe('Background.parse', () => {
  it('reads a colour, a picture or a page, with its placing', () => {
    expect(Background.defaults()).toMatchObject({
      colour: PDF_BACKGROUND_DEFAULT_COLOUR,
      opacity: 100,
      turn: 0,
    });
    expect(Background.parse(colour())).toEqual(colour());
    expect(Background.parse(page)).toEqual(page);
  });

  it('reads none outside its limits, malformed, or with two sources', () => {
    const bad: Record<string, unknown>[] = [
      { ...colour(), colour: 'blue' },
      { ...colour(), opacity: 101 },
      { ...colour(), turn: 181 },
      { ...colour(), offset: [0] },
      { ...colour(), pages: { only: 'third' } },
      { ...page, colour: '#ffffff' },
      { ...page, scale: { percent: 0 } },
      { ...placing },
    ];
    for (const each of bad) expect(Background.parse(each)).toBeNull();
  });
});

describe('Background entries', () => {
  it('are kept by id, another program’s only taken out', () => {
    expect(Background.idOfKey(Background.keyOf('b1'))).toBe('b1');
    expect(Background.idOfKey('watermark:b1')).toBeNull();
    expect(Background.parseEntry(BACKGROUND_OTHERS, colour())).toBeNull();
    expect(Background.parseEntry(BACKGROUND_OTHERS, { removed: true })).toEqual({ removed: true });
    const doc = PdfLiveChanges.load();
    expect(PdfChange.apply(doc, PdfChange.background('b1', page))).toBeNull();
    expect([...PdfLiveChanges.backgrounds(doc)]).toEqual([['b1', page]]);
    expect(PdfLiveChanges.rewrites(doc)).toBe(true);
    // blob-store.md "Holds and retention": its PDF is held while it stands.
    expect(pdfDigest(doc).blobKeys).toEqual([KEY]);
    expect(PdfChange.apply(doc, PdfChange.removeBackground('b1', false))).toBeNull();
    expect(PdfLiveChanges.backgrounds(doc).size).toBe(0);
  });

  it('stand in the order added, named by colour or file, a page or picture drawn as a sheet behind', () => {
    const shown = Background.shown(
      new Map([['f1', colour({ added: 5 })]]),
      new Map([['n1', page]]),
    );
    expect(shown.map(({ id }) => id)).toEqual(['n1', 'f1']);
    expect(Background.named(colour())).toBe(PDF_BACKGROUND_DEFAULT_COLOUR);
    expect(Background.named(page)).toBe('paper.pdf, page 1');
    expect(Background.sheetOf(colour())).toBeNull();
    expect(Background.sheetOf(page)).toMatchObject({ behind: true, file: KEY });
    expect(Background.blobOf(page)).toBe(KEY);
  });
});
