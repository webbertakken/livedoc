import { describe, expect, it } from 'vitest';
import { ADDED_LOOK } from './added-text-box';
import {
  HEADER_FOOTER_OTHERS,
  HeaderFooter,
  type HeaderFooterEntry,
  type HeaderFooterSet,
} from './header-footer';
import { PDF_TEXT_ASCENT_EM, PDF_TEXT_DESCENT_EM } from './box-layout';
import {
  PDF_HEADER_MAX_CHARS,
  PDF_HEADER_MAX_MARGIN_PT,
  PDF_HEADER_MAX_SIZE_PT,
  PDF_HEADER_ROOM_GAP_PT,
} from './limits';
import { PDF_TEXT_SINGLE_LEADING } from './text-box-shape';
import { PdfLiveChanges } from './live-changes';
import { PdfChange } from './pdf-change';

const set = (over: Partial<HeaderFooterSet> = {}): HeaderFooterSet => ({
  boxes: { footerCentre: 'Page <<page>> of <<pages>>' },
  font: 'Arimo',
  size: 10,
  colour: '#000000',
  margins: [36, 36, 72, 72],
  pages: {},
  date: '2026-12-20',
  dateFormat: 'dd/mm/yyyy',
  name: 'Annual report',
  title: '',
  added: 1,
  ...over,
});

const A4: readonly [number, number, number, number] = [0, 0, 595, 842];

describe('HeaderFooter.parse', () => {
  it('reads a set within its limits', () => {
    expect(HeaderFooter.parse(set())).toEqual(set());
  });

  it('drops boxes holding only spaces, and reads a set with no words as none', () => {
    expect(
      HeaderFooter.parse(set({ boxes: { headerLeft: 'x', footerLeft: '  ' } }))?.boxes,
    ).toEqual({ headerLeft: 'x' });
    expect(HeaderFooter.parse(set({ boxes: { headerLeft: ' ' } }))).toBeNull();
  });

  it('reads each value outside its limit as no set (live-editing-and-storage.md "The layout")', () => {
    const bad: Partial<Record<keyof HeaderFooterSet, unknown>>[] = [
      { boxes: { headerLeft: 'x'.repeat(PDF_HEADER_MAX_CHARS + 1) } },
      { boxes: { middle: 'x' } },
      { size: PDF_HEADER_MAX_SIZE_PT + 1 },
      { colour: 'red' },
      { margins: [0, 0, 0, PDF_HEADER_MAX_MARGIN_PT + 1] },
      { margins: [0, 0, 0] },
      { pages: { from: 3, to: 2 } },
      { pages: { only: 'third' } },
      { date: '2026-02-30' },
      { dateFormat: 'yy' },
      { font: 'Comic Sans' },
      { underline: false },
    ];
    for (const over of bad) expect(HeaderFooter.parse({ ...set(), ...over })).toBeNull();
  });

  it('reads a removal of a set of the stored file', () => {
    expect(HeaderFooter.parseEntry('s1', { removed: true })).toEqual({ removed: true });
    expect(HeaderFooter.parseEntry('s1', { removed: false })).toBeNull();
  });

  it("reads another program's headers and footers only as taken out (Another program's headers and footers)", () => {
    expect(HeaderFooter.parseEntry(HEADER_FOOTER_OTHERS, { removed: true })).toEqual({
      removed: true,
    });
    expect(HeaderFooter.parseEntry(HEADER_FOOTER_OTHERS, set())).toBeNull();
  });
});

describe('HeaderFooter keys', () => {
  it('keys a set by its id and reads the id back', () => {
    expect(HeaderFooter.idOfKey(HeaderFooter.keyOf('abc-1'))).toBe('abc-1');
    expect(HeaderFooter.idOfKey('bookmark:o:3')).toBeNull();
    expect(HeaderFooter.idOfKey('headerFooter:a b')).toBeNull();
    expect(HeaderFooter.idOfKey(HeaderFooter.keyOf(HEADER_FOOTER_OTHERS))).toBe(
      HEADER_FOOTER_OTHERS,
    );
    expect(HeaderFooter.isId(HEADER_FOOTER_OTHERS)).toBe(false);
  });
});

describe('HeaderFooter.shown', () => {
  it('stands the file sets and those added, each entry in place of the file set, in the order added', () => {
    const file = new Map([
      ['f1', set({ added: 5 })],
      ['f2', set({ added: 1 })],
    ]);
    const entries = new Map<string, HeaderFooterEntry>([
      ['f1', { removed: true }],
      ['n1', set({ added: 3 })],
      ['f2', set({ added: 1, size: 12 })],
    ]);
    const shown = HeaderFooter.shown(file, entries);
    expect(shown.map(({ id }) => id)).toEqual(['f2', 'n1']);
    expect(shown[0]!.set.size).toBe(12);
  });
});

describe('HeaderFooter.standsOn', () => {
  const on = (pages: HeaderFooterSet['pages'], page: number, count = 10) =>
    HeaderFooter.standsOn(set({ pages }), { page, pages: count });

  it('stands on every page by default', () => {
    expect([1, 5, 10].every((page) => on({}, page))).toBe(true);
  });

  it('keeps to a range, odd or even only, and leaves out the first page', () => {
    expect(on({ from: 2, to: 4 }, 1)).toBe(false);
    expect(on({ from: 2, to: 4 }, 4)).toBe(true);
    expect(on({ from: 2, to: 4 }, 5)).toBe(false);
    expect(on({ only: 'odd' }, 3)).toBe(true);
    expect(on({ only: 'odd' }, 4)).toBe(false);
    expect(on({ only: 'even' }, 4)).toBe(true);
    expect(on({ notFirst: true }, 1)).toBe(false);
    expect(on({ notFirst: true }, 2)).toBe(true);
  });
});

describe('HeaderFooter.words', () => {
  it('stands each token for what it names on the page', () => {
    const words = '<<page>>/<<pages>> <<date>> <<name>> <<title>>';
    expect(HeaderFooter.words(set(), words, { page: 3, pages: 14 })).toBe(
      '3/14 20/12/2026 Annual report Annual report',
    );
    expect(HeaderFooter.words(set({ title: 'Report' }), '<<title>>', { page: 1, pages: 1 })).toBe(
      'Report',
    );
  });

  it('leaves text that only looks like a token as it is', () => {
    expect(HeaderFooter.words(set(), '<<Page>> <<x>>', { page: 1, pages: 1 })).toBe(
      '<<Page>> <<x>>',
    );
  });

  it('writes the date in each format', () => {
    const formats = {
      'dd/mm/yyyy': '05/03/2026',
      'd mmmm yyyy': '5 March 2026',
      'yyyy-mm-dd': '2026-03-05',
      'mm/dd/yyyy': '03/05/2026',
      'mmmm d, yyyy': 'March 5, 2026',
    } as const;
    for (const [format, text] of Object.entries(formats))
      expect(HeaderFooter.dateText('2026-03-05', format as keyof typeof formats)).toBe(text);
  });
});

// document-tools.md "A set": Page numbers, Different on even pages.
describe('page numbers and even pages', () => {
  it('writes the page number in its style from its start', () => {
    const roman = set({ numbers: { style: 'i', start: 3 } });
    expect(HeaderFooter.words(roman, '<<page>>/<<pages>>', { page: 2, pages: 9 })).toBe('iv/9');
    const letters = set({ numbers: { style: 'A', start: 1 } });
    expect(HeaderFooter.words(letters, '<<page>>', { page: 27, pages: 30 })).toBe('AA');
  });

  it('reads figures from 1 as no numbers, and a style or start outside its limits as no set', () => {
    expect(HeaderFooter.parse({ ...set(), numbers: { style: '1', start: 1 } })).toEqual(set());
    expect(HeaderFooter.parse({ ...set(), numbers: { style: 'x', start: 1 } })).toBeNull();
    expect(HeaderFooter.parse({ ...set(), numbers: { style: 'i', start: 0 } })).toBeNull();
    expect(HeaderFooter.parse({ ...set(), numbers: { style: 'i', start: 1.5 } })).toBeNull();
  });

  it('takes the even six on even pages, an empty one drawing nothing there', () => {
    const differs = set({
      boxes: { footerRight: 'Odd <<page>>' },
      evenBoxes: { footerLeft: 'Even <<page>>' },
    });
    expect(HeaderFooter.parse(differs)).toEqual(differs);
    expect(HeaderFooter.textEqual(differs, { page: 1, pages: 2 })).toBe('Footer, right: Odd 1');
    expect(HeaderFooter.textEqual(differs, { page: 2, pages: 2 })).toBe('Footer, left: Even 2');
    const blankEven = set({ evenBoxes: {} });
    expect(HeaderFooter.parse(blankEven)).toEqual(blankEven);
    expect(HeaderFooter.placed(blankEven, { box: A4, turn: 0 }, { page: 2, pages: 2 })).toEqual([]);
  });
});

describe('HeaderFooter.named and textEqual', () => {
  it('names a set by its first box with words', () => {
    expect(HeaderFooter.named(set())).toBe('Footer, centre: Page <<page>> of <<pages>>');
  });

  it('says what a set draws on a page', () => {
    const both = set({ boxes: { headerLeft: 'Annual report', footerCentre: 'Page <<page>>' } });
    expect(HeaderFooter.textEqual(both, { page: 3, pages: 14 })).toBe(
      'Header, left: Annual report; Footer, centre: Page 3',
    );
  });
});

describe('HeaderFooter.placed', () => {
  it('places the header below the top margin and the footer above the bottom one, across the side margins', () => {
    const both = set({ boxes: { headerLeft: 'Top', footerRight: 'Bottom' }, size: 10 });
    const [header, footer] = HeaderFooter.placed(both, { box: A4, turn: 0 }, { page: 1, pages: 1 });
    expect(header!.subtype).toBe('Header');
    expect(header!.look.at.x).toBeCloseTo(72);
    // The first line's top, its ascent above the baseline, stands 36 points below the top.
    expect(header!.look.at.y).toBeCloseTo(842 - 36 - 8);
    expect(header!.look.width).toBeCloseTo(595 - 144);
    expect(header!.format).toEqual({ align: 'left' });
    expect(footer!.subtype).toBe('Footer');
    // The last line's bottom, its descent below the baseline, stands 36 points above the bottom.
    expect(footer!.look.at.y).toBeCloseTo(36 + 2);
    expect(footer!.format).toEqual({ align: 'right' });
    expect(footer!.text).toEqual([
      { text: 'Bottom', look: ADDED_LOOK, format: { colour: '#000000' } },
    ]);
  });

  it("raises a footer by its line breaks, so its last line's bottom keeps the margin", () => {
    const two = set({ boxes: { footerLeft: 'One\nTwo' }, size: 10 });
    const [footer] = HeaderFooter.placed(two, { box: A4, turn: 0 }, { page: 1, pages: 1 });
    expect(footer!.look.at.y).toBeCloseTo(36 + 2 + 12);
  });

  it('puts the header at the top of the page as shown, turned to read upright', () => {
    const header = set({ boxes: { headerCentre: 'Top' }, size: 10 });
    // Turned a quarter clockwise: the shown top is the page's own left edge, the text running up it.
    const [turned] = HeaderFooter.placed(header, { box: A4, turn: 90 }, { page: 1, pages: 1 });
    const [upright] = HeaderFooter.placed(
      header,
      { box: [0, 0, 842, 595], turn: 0 },
      { page: 1, pages: 1 },
    );
    expect(turned!.format).toEqual({ align: 'centre', turn: 90 });
    expect(turned!.look.width).toBeCloseTo(upright!.look.width);
    // Its middle, at the shown top, is near the page's left edge, halfway up.
    const middleX = turned!.look.at.x + turned!.look.width / 2;
    const middleY = turned!.look.at.y + 3;
    expect(middleY).toBeCloseTo(842 / 2);
    expect(middleX).toBeCloseTo(36 + 8 - 3);
  });

  it('turns the other ways: half round, and three quarters as a quarter back', () => {
    const header = set({ boxes: { headerLeft: 'Top' } });
    const at = { page: 1, pages: 1 };
    expect(HeaderFooter.placed(header, { box: A4, turn: 180 }, at)[0]!.format.turn).toBe(180);
    expect(HeaderFooter.placed(header, { box: A4, turn: 270 }, at)[0]!.format.turn).toBe(-90);
  });

  it('places a box within the crop box, wherever it stands', () => {
    const [header] = HeaderFooter.placed(
      set({ boxes: { headerLeft: 'x' } }),
      { box: [100, 100, 695, 942], turn: 0 },
      { page: 1, pages: 1 },
    );
    expect(header!.look.at.x).toBeCloseTo(172);
  });

  it('stands nowhere where the side margins leave too little room', () => {
    const narrow = set({ margins: [36, 36, 300, 300] });
    expect(HeaderFooter.placed(narrow, { box: A4, turn: 0 }, { page: 1, pages: 1 })).toEqual([]);
  });

  it('underlines every box where the set is underlined', () => {
    const [footer] = HeaderFooter.placed(
      set({ underline: true }),
      { box: A4, turn: 0 },
      { page: 2, pages: 3 },
    );
    expect(footer!.text[0]).toEqual({
      text: 'Page 2 of 3',
      look: ADDED_LOOK,
      format: { colour: '#000000', underline: true },
    });
  });
});

// live-editing-and-storage.md "The layout": a set is the `document` root's entry `headerFooter:<id>`.
// document-tools.md "Shrinking the page to make room": the page as shown less the header's band and the footer's.
describe('HeaderFooter.room', () => {
  const frame = { box: [0, 0, 600, 800] as const, turn: 0 as const };
  const at = { page: 1, pages: 2 };
  // A line of 10 points: its ascent and descent.
  const line = 10 * (PDF_TEXT_ASCENT_EM + PDF_TEXT_DESCENT_EM);
  const both = set({
    boxes: { headerLeft: 'One', headerRight: 'One\nTwo', footerCentre: 'Foot' },
    size: 10,
    margins: [40, 20, 72, 72],
  });

  it('lies between the header’s last line and the footer’s first, a gap from each, centred across', () => {
    const room = HeaderFooter.room(both, frame, at)!;
    const top = 40 + line + 10 * PDF_TEXT_SINGLE_LEADING + PDF_HEADER_ROOM_GAP_PT;
    const bottom = 20 + line + PDF_HEADER_ROOM_GAP_PT;
    expect(room.top).toBeCloseTo(top, 6);
    expect(room.scale).toBeCloseTo((800 - top - bottom) / 800, 6);
    expect(room.left).toBeCloseTo((600 * (1 - room.scale)) / 2, 6);
  });

  it('keeps the top of a page with a footer alone, by the page as shown', () => {
    const room = HeaderFooter.room(
      set({ boxes: { footerLeft: 'Foot' }, size: 10, margins: [40, 20, 72, 72] }),
      { ...frame, turn: 90 },
      at,
    )!;
    expect(room.top).toBe(0);
    expect(room.scale).toBeCloseTo((600 - 20 - line - PDF_HEADER_ROOM_GAP_PT) / 600, 6);
  });

  it('is none asked where the set draws nothing, and none left where it takes too much', () => {
    expect(HeaderFooter.room({ ...both, pages: { from: 2 } }, frame, at)).toBeUndefined();
    expect(
      HeaderFooter.room({ ...both, evenBoxes: {} }, frame, { page: 2, pages: 2 }),
    ).toBeUndefined();
    expect(HeaderFooter.room({ ...both, margins: [360, 260, 72, 72] }, frame, at)).toBeNull();
  });
});

describe('a set in the live changes', () => {
  it('is put whole, read back, and makes the bake a rewrite', () => {
    const doc = PdfLiveChanges.load();
    expect(PdfChange.apply(doc, PdfChange.headerFooter('s1', set()))).toBeNull();
    expect([...PdfLiveChanges.headerFooters(doc)]).toEqual([['s1', set()]]);
    expect(PdfLiveChanges.rewrites(doc)).toBe(true);
  });

  it('holds a set of the stored file taken out, and takes an added one away whole', () => {
    const doc = PdfLiveChanges.load();
    PdfChange.apply(doc, PdfChange.removeHeaderFooter('file', true));
    PdfChange.apply(doc, PdfChange.headerFooter('added', set()));
    PdfChange.apply(doc, PdfChange.removeHeaderFooter('added', false));
    expect([...PdfLiveChanges.headerFooters(doc)]).toEqual([['file', { removed: true }]]);
  });

  it('reads an entry outside its limits as none', () => {
    const doc = PdfLiveChanges.load();
    PdfChange.apply(doc, PdfChange.headerFooter('s1', set({ size: 1_000 })));
    expect(PdfLiveChanges.headerFooters(doc).size).toBe(0);
  });

  it('is taken back as one step', () => {
    const doc = PdfLiveChanges.load();
    const change = PdfChange.headerFooter('s1', set());
    const back = PdfChange.inverse(doc, change)!;
    PdfChange.apply(doc, change);
    PdfChange.apply(doc, back);
    expect(PdfLiveChanges.headerFooters(doc).size).toBe(0);
  });
});
