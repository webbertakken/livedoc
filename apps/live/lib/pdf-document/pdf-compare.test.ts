// docs/specs/035-pdf-documents/document-tools.md "The compare view": the summary counts each kind; the list names each
// difference, quoting its words cut at PDF_COMPARE_QUOTE_MAX_CHARS; a side's texts are read up to PDF_COMPARE_MAX_PAGES.
import { describe, expect, it, vi } from 'vitest';
import {
  PDF_COMPARE_MAX_PAGES,
  PDF_COMPARE_QUOTE_MAX_CHARS,
  type CompareDifference,
} from '@livedoc/pdf-documents';
import {
  COMPARE_OPTIONS_NONE,
  compareCut,
  compareOptionsOf,
  withObjects,
  compareSummary,
  differenceName,
  openSide,
  PDF_COMPARE_COPY,
  quoted,
  readSideTexts,
  type CompareEngine,
  type CompareSide,
} from './pdf-compare';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const words = (kind: 'replaced' | 'inserted' | 'deleted', left: string, right: string) =>
  ({
    kind,
    left: 2,
    right: 3,
    leftSpan: left ? [0, left.length] : null,
    rightSpan: right ? [0, right.length] : null,
    leftWords: left,
    rightWords: right,
  }) as const satisfies CompareDifference;

describe('differenceName', () => {
  it('names each kind by the right side’s page, a removed page by the left’s', () => {
    expect(differenceName(words('replaced', 'thirty days', 'sixty days'))).toBe(
      'Page 4: ‘thirty days’ replaced by ‘sixty days’',
    );
    expect(differenceName(words('inserted', '', 'and the buyer'))).toBe(
      'Page 4: ‘and the buyer’ inserted',
    );
    expect(differenceName(words('deleted', 'net', ''))).toBe('Page 4: ‘net’ deleted');
    expect(differenceName({ kind: 'throughout', left: 0, right: 3 })).toBe(
      'Page 4: changed throughout',
    );
    expect(differenceName({ kind: 'added', right: 2 })).toBe('Page 3 added');
    expect(differenceName({ kind: 'removed', left: 6 })).toBe('Page 7 removed');
    expect(differenceName({ kind: 'moved', left: 1, right: 4 })).toBe('Page 2 moved to page 5');
  });

  it('cuts quoted words at the most characters, never inside a character', () => {
    const long = '😀'.repeat(PDF_COMPARE_QUOTE_MAX_CHARS + 5);
    expect(quoted(long)).toBe(`‘${'😀'.repeat(PDF_COMPARE_QUOTE_MAX_CHARS)}…’`);
    expect(quoted('a'.repeat(PDF_COMPARE_QUOTE_MAX_CHARS))).toBe(
      `‘${'a'.repeat(PDF_COMPARE_QUOTE_MAX_CHARS)}’`,
    );
  });
});

describe('compareSummary', () => {
  it('counts each kind found, in order', () => {
    expect(
      compareSummary([
        { kind: 'added', right: 0 },
        words('inserted', '', 'a'),
        words('replaced', 'a', 'b'),
        words('replaced', 'a', 'b'),
        { kind: 'added', right: 4 },
        { kind: 'moved', left: 1, right: 2 },
      ]),
    ).toBe('2 replaced · 1 inserted · 2 pages added · 1 page moved');
  });

  it('says where nothing differs', () => {
    expect(compareSummary([])).toBe(PDF_COMPARE_COPY.none);
  });
});

describe('reading a side', () => {
  const engine = (pages: number) =>
    ({
      open: vi.fn(async () => ({
        ok: true,
        pages: Array.from({ length: pages }, () => ({})),
        document: {},
      })),
      unlock: vi.fn(),
      pageText: vi.fn(async (index: number) => ({ text: `p${index}` })),
      compareTexts: vi.fn(),
      drawPage: vi.fn(),
      drawTile: vi.fn(),
      close: vi.fn(),
    }) as unknown as CompareEngine & { pageText: ReturnType<typeof vi.fn> };

  it('reads texts up to the most pages a side compares, and says the rest are not', async () => {
    const big = engine(PDF_COMPARE_MAX_PAGES + 1);
    expect(await readSideTexts(big, PDF_COMPARE_MAX_PAGES + 1)).toHaveLength(PDF_COMPARE_MAX_PAGES);
    const side = (pages: number) => ({ pages: { length: pages } }) as unknown as CompareSide;
    expect(compareCut(side(PDF_COMPARE_MAX_PAGES + 1), side(1))).toBe(true);
    expect(compareCut(side(PDF_COMPARE_MAX_PAGES), side(PDF_COMPARE_MAX_PAGES))).toBe(false);
  });

  it('opens a side, or says it asks a password or cannot be read', async () => {
    const asks = engine(1);
    vi.mocked(asks.open).mockResolvedValueOnce({ ok: false, needsPassword: true, wrong: true });
    expect(await openSide(asks, new Uint8Array(1))).toEqual({ outcome: 'password', wrong: true });
    vi.mocked(asks.open).mockResolvedValueOnce({ ok: false, refusal: 'pdf_damaged' });
    expect(await openSide(asks, new Uint8Array(1))).toEqual({ outcome: 'unreadable' });
    expect(await openSide(engine(2), new Uint8Array(1))).toMatchObject({ outcome: 'open' });
  });
});

describe('pictures and marks', () => {
  const box = [0, 0, 10, 10] as const;

  it('names them by the right side’s page, a mark by the file’s word for its kind', () => {
    expect(
      differenceName({ kind: 'picture-changed', left: 0, right: 2, leftBox: box, rightBox: box }),
    ).toBe('Page 3: picture changed');
    expect(differenceName({ kind: 'picture-added', left: 0, right: 2, rightBox: box })).toBe(
      'Page 3: picture added',
    );
    expect(differenceName({ kind: 'picture-removed', left: 0, right: 2, leftBox: box })).toBe(
      'Page 3: picture removed',
    );
    expect(
      differenceName({ kind: 'mark-added', left: 0, right: 1, mark: 'highlight', rightBox: box }),
    ).toBe('Page 2: highlight added');
    expect(
      differenceName({ kind: 'mark-removed', left: 0, right: 1, mark: 'text', leftBox: box }),
    ).toBe('Page 2: text removed');
    expect(
      compareSummary([
        { kind: 'picture-changed', left: 0, right: 2, leftBox: box, rightBox: box },
        { kind: 'mark-added', left: 0, right: 1, mark: 'square', rightBox: box },
        { kind: 'mark-added', left: 0, right: 1, mark: 'square', rightBox: box },
      ]),
    ).toBe('1 picture changed · 2 marks added');
  });

  const sideOf = (objects: unknown) =>
    ({
      engine: { comparedObjects: vi.fn(async () => objects) },
      pages: [],
      texts: [],
    }) as unknown as CompareSide;

  it('puts each pair’s pictures and marks after its words, and leaves marks out where asked', async () => {
    const left = sideOf({ pictures: [{ box, digest: 'a' }], marks: [] });
    const right = sideOf({
      pictures: [{ box, digest: 'b' }],
      marks: [{ id: 'n', kind: 'square', box }],
    });
    const compared = {
      ok: true as const,
      rows: [
        { kind: 'added' as const, right: 0 },
        { kind: 'matched' as const, left: 0, right: 1 },
      ],
      differences: [{ kind: 'added' as const, right: 0 }, words('replaced', 'a', 'b')].map(
        (difference, at) => (at === 1 ? { ...difference, left: 0, right: 1 } : difference),
      ),
    };
    expect((await withObjects(left, right, compared)).map((d) => d.kind)).toEqual([
      'added',
      'replaced',
      'picture-changed',
      'mark-added',
    ]);
    expect(
      (
        await withObjects(left, right, compared, { ...COMPARE_OPTIONS_NONE, ignoreMarks: true })
      ).map((d) => d.kind),
    ).toEqual(['added', 'replaced', 'picture-changed']);
  });

  it('adds none for a page whose objects cannot be read', async () => {
    const compared = {
      ok: true as const,
      rows: [{ kind: 'matched' as const, left: 0, right: 0 }],
      differences: [],
    };
    expect(await withObjects(sideOf(null), sideOf({ pictures: [], marks: [] }), compared)).toEqual(
      [],
    );
  });
});

describe('compareOptionsOf', () => {
  it('reads the Options remembered, none ticked where they cannot be read', () => {
    expect(compareOptionsOf('{"ignoreMarks":true}')).toEqual({
      ignoreMarks: true,
      ignoreHeaders: false,
      textOnly: false,
    });
    expect(compareOptionsOf('{"textOnly":true,"ignoreHeaders":"yes"}')).toEqual({
      ignoreMarks: false,
      ignoreHeaders: false,
      textOnly: true,
    });
    expect(compareOptionsOf('not json')).toEqual(COMPARE_OPTIONS_NONE);
    expect(compareOptionsOf(null)).toEqual(COMPARE_OPTIONS_NONE);
    expect(compareOptionsOf('[1]')).toEqual(COMPARE_OPTIONS_NONE);
  });
});
