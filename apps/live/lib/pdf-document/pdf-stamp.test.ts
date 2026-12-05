// docs/specs/035-pdf-documents/marks.md "Stamps": a stamp's colour by its tone; a dynamic stamp's second line, the
// display name and the browser's date and 24-hour time; placed at its natural size, at most a third of the page's
// width, centred on the press and moved onto the page; "Limits": PDF_MAX_MARKS; live-editing-and-storage.md
// "The layout".
import { describe, expect, it } from 'vitest';
import { standardColours, type BlobKey } from '@livedoc/document';
import {
  MarkTurn,
  PageName,
  PageReading,
  PDF_MAX_MARKS,
  PdfLiveChanges,
  StampLayout,
  Stamps,
  type Box,
  type CustomStampRecord,
} from '@livedoc/pdf-documents';
import {
  addCustomStamp,
  addStamp,
  fitInto,
  customStampLines,
  CUSTOM_STAMP_COLOUR,
  placeNatural,
  placeStamp,
  STAMP_COLOURS,
  stampKindName,
  stampLines,
  stampWhen,
} from './pdf-stamp';
import { PDF_LOCAL_ORIGIN } from './pdf-undo';

const stored = { blob: 'ab'.repeat(32) as BlobKey, pages: 2 };
const page = PageName.ofObject(4);
const LETTER: Box = [0, 0, 612, 792];
const UPRIGHT = PageReading.of(LETTER, 0);
// 21 November 2026, 14:02 in this browser's own time.
const NOW = new Date(2026, 10, 21, 14, 2, 30).getTime();
const approved = Stamps.of('approved')!;
const approvedBy = Stamps.of('approved-by')!;

const strong = (name: string) =>
  standardColours('strong', 'light').find((colour) => colour.name === name)!.hex;

describe('a stamp’s colour', () => {
  it('is the colour picker’s strong tone for light paper of its tone', () => {
    expect(STAMP_COLOURS).toEqual({
      green: strong('green'),
      red: strong('red'),
      blue: strong('blue'),
    });
  });
});

describe('stampWhen', () => {
  it('reads the browser’s date and 24-hour time, the month cut to three letters', () => {
    expect(stampWhen(NOW)).toBe('21 Nov 2026, 14:02');
    expect(stampWhen(new Date(2026, 8, 3, 9, 5).getTime())).toBe('3 Sep 2026, 09:05');
    expect(stampWhen(new Date(2027, 0, 1, 0, 0).getTime())).toBe('1 Jan 2027, 00:00');
  });
});

describe('stampLines', () => {
  it('draws a standard stamp’s name in capitals, alone', () => {
    expect(stampLines(Stamps.of('not-for-public-release')!, { author: 'Ada', now: NOW })).toEqual([
      'NOT FOR PUBLIC RELEASE',
    ]);
  });

  it('adds a dynamic stamp’s second line: who placed it, and when', () => {
    expect(stampLines(approvedBy, { author: 'Ada Lovelace', now: NOW })).toEqual([
      'APPROVED',
      'by Ada Lovelace, 21 Nov 2026, 14:02',
    ]);
  });

  it('says the time alone where the person has no name to give', () => {
    expect(stampLines(approvedBy, { author: '  ', now: NOW })).toEqual([
      'APPROVED',
      '21 Nov 2026, 14:02',
    ]);
  });
});

// marks.md "Stamps": a person's stamp identity, written only into the dynamic stamps they place.
describe('stampLines with a stamp identity', () => {
  const identity = { title: 'Chief Engineer', organisation: 'Analytical Ltd', unit: 'Engines' };

  it('adds a dynamic stamp’s third line: the title and the organisation, never the unit', () => {
    expect(stampLines(approvedBy, { author: 'Ada Lovelace', now: NOW, identity })).toEqual([
      'APPROVED',
      'by Ada Lovelace, 21 Nov 2026, 14:02',
      'Chief Engineer, Analytical Ltd',
    ]);
  });

  it('keeps two lines where neither the title nor the organisation is set', () => {
    const lines = stampLines(approvedBy, {
      author: 'Ada',
      now: NOW,
      identity: { unit: 'Engines', email: 'ada@example.org' },
    });
    expect(lines).toHaveLength(2);
  });

  it('never gives a standard stamp the identity', () => {
    expect(stampLines(approved, { author: 'Ada', now: NOW, identity })).toEqual(['APPROVED']);
  });

  it('cuts a third line wider than the stamp with an ellipsis', () => {
    const long = {
      organisation: 'The Analytical Society of London for the Advancement of Engines',
    };
    const [, , third] = stampLines(approvedBy, { author: 'Ada', now: NOW, identity: long });
    expect(third).toMatch(/…$/);
    expect(third!.length).toBeLessThan(long.organisation.length);
  });
});

describe('stampKindName', () => {
  it('names a stamp’s category in telemetry', () => {
    expect(stampKindName(approved)).toBe('Standard');
    expect(stampKindName(approvedBy)).toBe('Dynamic');
  });
});

describe('placeStamp', () => {
  const lines = ['APPROVED'];
  const natural = StampLayout.natural(lines);

  it('places a stamp at its natural size, centred on the press', () => {
    const placed = placeStamp(lines, { x: 300, y: 400 }, LETTER);
    const wanted = [
      300 - natural.width / 2,
      400 - natural.height / 2,
      300 + natural.width / 2,
      400 + natural.height / 2,
    ];
    placed.forEach((n, at) => expect(n).toBeCloseTo(wanted[at]!, 9));
  });

  it('is at most a third of the page’s width, kept in proportion', () => {
    const narrow: Box = [0, 0, natural.width * 1.5, 792];
    const [left, bottom, right, top] = placeStamp(
      lines,
      { x: natural.width * 0.75, y: 400 },
      narrow,
    );
    expect(right - left).toBeCloseTo(natural.width / 2, 9);
    expect(top - bottom).toBeCloseTo(natural.height / 2, 9);
  });

  it('is moved onto its page where it would leave it, at any side', () => {
    const [left, bottom] = placeStamp(lines, { x: 2, y: 1 }, LETTER);
    expect([left, bottom]).toEqual([0, 0]);
    const [, , right, top] = placeStamp(lines, { x: 611, y: 791 }, LETTER);
    expect([right, top]).toEqual([612, 792]);
    const [offsetLeft] = placeStamp(lines, { x: 50, y: 400 }, [40, 0, 652, 792]);
    expect(offsetLeft).toBe(40);
  });
});

describe('addStamp', () => {
  const by = (id: string) => ({ author: 'Ada Lovelace', now: NOW, id });

  it('makes the stamp, in its colour, centred on the press, as one change that names the stored file', () => {
    const doc = PdfLiveChanges.load();
    const origins: unknown[] = [];
    doc.on('update', (_update: Uint8Array, origin: unknown) => origins.push(origin));
    const made = addStamp(
      doc,
      { page, stored, reading: UPRIGHT },
      approvedBy,
      { x: 300, y: 400 },
      by('s1'),
    );
    expect(made.ok).toBe(true);
    const lines = ['APPROVED', 'by Ada Lovelace, 21 Nov 2026, 14:02'];
    expect(PdfLiveChanges.marks(doc)).toEqual([
      {
        id: 's1',
        kind: 'stamp',
        page,
        rect: placeStamp(lines, { x: 300, y: 400 }, LETTER),
        stamp: 'approved-by',
        lines,
        colour: strong('green'),
        opacity: 1,
        author: 'Ada Lovelace',
        createdAt: NOW,
        modifiedAt: NOW,
      },
    ]);
    expect(PdfLiveChanges.stored(doc)).toEqual(stored);
    expect(origins).toEqual([PDF_LOCAL_ORIGIN]);
  });

  it('keeps the stored file named before, beside a mark made before it', () => {
    const doc = PdfLiveChanges.load();
    addStamp(doc, { page, stored, reading: UPRIGHT }, approved, { x: 100, y: 100 }, by('a1'));
    addStamp(
      doc,
      { page, stored, reading: UPRIGHT },
      Stamps.of('rejected')!,
      { x: 300, y: 300 },
      by('a2'),
    );
    expect(PdfLiveChanges.marks(doc).map((mark) => mark.colour)).toEqual([
      strong('green'),
      strong('red'),
    ]);
  });

  it('makes nothing of a page with no room to place it', () => {
    const doc = PdfLiveChanges.load();
    const nowhere: Box = [Infinity, Infinity, -Infinity, -Infinity];
    expect(
      addStamp(
        doc,
        { page, stored, reading: PageReading.of(nowhere, 0) },
        approved,
        { x: 1, y: 1 },
        by('s1'),
      ),
    ).toEqual({
      ok: false,
      reason: 'no_stamp',
    });
    expect(PdfLiveChanges.marks(doc)).toEqual([]);
  });

  it('is refused past PDF_MAX_MARKS', () => {
    const doc = PdfLiveChanges.load();
    doc.transact(() => {
      const marks = doc.getMap('marks');
      for (let n = 0; n < PDF_MAX_MARKS; n += 1) marks.set(`m${n}`, 1);
    });
    expect(
      addStamp(doc, { page, stored, reading: UPRIGHT }, approved, { x: 1, y: 1 }, by('s1')),
    ).toEqual({
      ok: false,
      reason: 'pdf_too_many_marks',
    });
  });
});

// custom-stamps.md "Placing one": at its natural size, at most a third of the page's width, its shape kept; the mark
// names its id, its name as its one line, its picture, and no category.
const custom: CustomStampRecord = {
  id: 'custom-0b7c3c2e-5a8f-4f21-9a43-1f2d3e4c5b6a',
  name: 'Paid',
  category: 'Accounts',
  picture: { key: 'cd'.repeat(32) as BlobKey, type: 'png', width: 800, height: 400 },
  natural: { width: 600, height: 300 },
  createdAt: 1,
  updatedAt: 1,
};

describe('addCustomStamp', () => {
  it('places its picture at most a third of the page wide, centred on the press', () => {
    const doc = PdfLiveChanges.load();
    const made = addCustomStamp(
      doc,
      { page, stored, reading: UPRIGHT },
      custom,
      { x: 306, y: 396 },
      { author: 'Ada', now: NOW, id: 'c1' },
    );
    expect(made.ok).toBe(true);
    expect(PdfLiveChanges.marks(doc)).toEqual([
      {
        id: 'c1',
        kind: 'stamp',
        page,
        rect: [204, 345, 408, 447],
        stamp: custom.id,
        lines: ['Paid'],
        picture: custom.picture,
        colour: CUSTOM_STAMP_COLOUR,
        opacity: 1,
        author: 'Ada',
        createdAt: NOW,
        modifiedAt: NOW,
      },
    ]);
    expect(PdfLiveChanges.stored(doc)).toEqual(stored);
  });

  // signing.md "Drawn signatures": a drawn signature is a stamp mark with signing set, at its natural size.
  it('places a drawn signature as a stamp mark marked for signing, its words its kind', () => {
    const signature = {
      ...custom,
      name: 'Signature',
      category: 'Signatures',
      natural: { width: 180, height: 60 },
      signing: 'signature' as const,
    };
    const doc = PdfLiveChanges.load();
    addCustomStamp(
      doc,
      { page, stored, reading: UPRIGHT },
      signature,
      { x: 306, y: 396 },
      {
        author: 'Ada',
        now: NOW,
        id: 's1',
      },
    );
    expect(PdfLiveChanges.marks(doc)).toMatchObject([
      { id: 's1', rect: [216, 366, 396, 426], lines: ['Signature'], signing: 'signature' },
    ]);
  });

  // signing.md "Drawn signatures": a press inside a signature field fits it to the field's box, shape kept, centred.
  it('fits a drawn signature into a signature field’s box', () => {
    expect(fitInto({ width: 180, height: 60 }, [100, 100, 300, 140])).toEqual([140, 100, 260, 140]);
    expect(fitInto({ width: 72, height: 72 }, [0, 0, 100, 50])).toEqual([25, 0, 75, 50]);
    const doc = PdfLiveChanges.load();
    addCustomStamp(
      doc,
      { page, stored, reading: UPRIGHT, fit: [100, 100, 400, 200] },
      { ...custom, natural: { width: 180, height: 60 }, signing: 'signature' as const },
      { x: 10, y: 10 },
      { author: 'Ada', now: NOW, id: 'f1' },
    );
    expect(PdfLiveChanges.marks(doc)).toMatchObject([{ rect: [100, 100, 400, 200] }]);
  });

  // custom-stamps.md "Placing one": one that shows who and when carries a dynamic stamp's lines under its name,
  // placed at its picture's natural width and the height that gives the whole.
  it('places one that shows who and when with who, when and their identity', () => {
    const dynamic = { ...custom, dynamic: true as const };
    const by = { author: 'Ada', now: NOW, identity: { title: 'Chief Engineer' } };
    expect(customStampLines(dynamic, by)).toEqual([
      'Paid',
      'by Ada, 21 Nov 2026, 14:02',
      'Chief Engineer',
    ]);
    expect(customStampLines(custom, by)).toEqual(['Paid']);
    const doc = PdfLiveChanges.load();
    addCustomStamp(
      doc,
      { page, stored, reading: UPRIGHT },
      dynamic,
      { x: 306, y: 396 },
      {
        ...by,
        id: 'c2',
      },
    );
    const [mark] = PdfLiveChanges.marks(doc) as unknown as [{ rect: Box; lines: string[] }];
    expect(mark.lines).toHaveLength(3);
    const natural = StampLayout.picturedNatural(mark.lines, custom.natural);
    const [left, bottom, right, top] = mark.rect;
    expect(right - left).toBeCloseTo(204, 6);
    expect(top - bottom).toBeCloseTo((natural.height * 204) / natural.width, 6);
  });

  it('cuts a long identity line under its picture to the width of who and when', () => {
    const lines = customStampLines(
      { ...custom, dynamic: true },
      { author: 'Ada', now: NOW, identity: { title: 'T'.repeat(80) } },
    );
    expect(lines[2]!.endsWith('…')).toBe(true);
  });

  it('keeps a small one at its natural size', () => {
    expect(placeNatural({ width: 60, height: 30 }, { x: 100, y: 100 }, LETTER)).toEqual([
      70, 85, 130, 115,
    ]);
  });
});

// marks.md "On a page the file turns": a stamp made on a page the file turns stands at the page's turn, placed and
// sized on the page as it reads; signing.md "Drawn signatures": a signature field's box taken as it reads.
describe('a stamp on a page the file turns', () => {
  const by = (id: string) => ({ author: 'Ada Lovelace', now: NOW, id });
  const lines = ['APPROVED'];

  it.each([0, 90, 180, 270])(
    'stands at the page’s turn, centred on the press, as wide as it reads: %i',
    (turn) => {
      const doc = PdfLiveChanges.load();
      const reading = PageReading.of(LETTER, turn);
      addStamp(doc, { page, stored, reading }, approved, { x: 300, y: 400 }, by('s1'));
      const [mark] = PdfLiveChanges.marks(doc) as unknown as [{ rect: Box; turn?: number }];
      expect(mark.turn).toBe(MarkTurn.normal(turn));
      // Upright in its own frame: its natural size, as a stamp on an unturned page has.
      const upright = placeStamp(lines, { x: 300, y: 400 }, LETTER);
      expect(mark.rect[2] - mark.rect[0]).toBeCloseTo(upright[2] - upright[0], 6);
      expect(mark.rect[3] - mark.rect[1]).toBeCloseTo(upright[3] - upright[1], 6);
      // Centred on the press.
      expect((mark.rect[0] + mark.rect[2]) / 2).toBeCloseTo(300, 6);
      expect((mark.rect[1] + mark.rect[3]) / 2).toBeCloseTo(400, 6);
    },
  );

  it('is held on the page as it reads', () => {
    const doc = PdfLiveChanges.load();
    const reading = PageReading.of(LETTER, 90);
    addStamp(doc, { page, stored, reading }, approved, { x: 1, y: 1 }, by('s1'));
    const [mark] = PdfLiveChanges.marks(doc) as unknown as [{ rect: Box; turn?: number }];
    const [left, bottom, right, top] = MarkTurn.shownBox(mark.rect, mark.turn);
    // Within a float's error of the page's edges.
    expect(left).toBeGreaterThan(-1e-9);
    expect(bottom).toBeGreaterThan(-1e-9);
    expect(right).toBeLessThan(612 + 1e-9);
    expect(top).toBeLessThan(792 + 1e-9);
  });

  it.each([90, 180, 270])('fits a drawn signature into a field’s box as it reads: %i', (turn) => {
    const doc = PdfLiveChanges.load();
    const reading = PageReading.of(LETTER, turn);
    // A field as the page reads it 300 wide and 100 high: on the page, turned with it.
    const field = PageReading.placed(reading, [100, 100, 400, 200]);
    const fieldBox = MarkTurn.shownBox(field.rect, field.turn);
    addCustomStamp(
      doc,
      { page, stored, reading, fit: fieldBox },
      { ...custom, natural: { width: 180, height: 60 }, signing: 'signature' as const },
      { x: 10, y: 10 },
      { author: 'Ada', now: NOW, id: 'f1' },
    );
    const [mark] = PdfLiveChanges.marks(doc) as unknown as [{ rect: Box; turn?: number }];
    expect(mark.turn).toBe(turn);
    expect(mark.rect.map((n) => Math.round(n))).toEqual(field.rect.map((n) => Math.round(n)));
  });
});
