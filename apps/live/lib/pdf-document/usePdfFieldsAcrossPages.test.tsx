// @vitest-environment jsdom
// building-fields.md "Arranging fields": Across pages. Duplicate across pages… copies what is selected onto the pages
// chosen but its own, joined or each its own, one write on the selection's page; refusals said in words.
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PageName, type BuiltField, type BuiltFieldId } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { DUPLICATE_FIELDS_ACROSS } from './pdf-menus';
import { PdfFieldsAcrossCopy, usePdfFieldsAcrossPages } from './usePdfFieldsAcrossPages';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
afterEach(() => vi.clearAllMocks());

const PAGES = [
  { name: PageName.ofObject(4), label: 'i' },
  { name: PageName.ofObject(8), label: null },
  { name: PageName.ofObject(12) },
];
const TOTAL: BuiltField = {
  type: 'text',
  name: 'Total',
  page: PAGES[1]!.name,
  rect: [72, 600, 216, 622],
  added: 1,
};

function setUp({
  picked = ['n:a'],
  pages = PAGES,
}: { picked?: string[]; pages?: typeof PAGES } = {}) {
  const copy = vi.fn(
    (copies: readonly BuiltField[], _from: PageName): readonly BuiltFieldId[] | null =>
      copies.map((_, at) => `n:copy-${at}`),
  );
  const view = renderHook(() =>
    usePdfFieldsAcrossPages({
      picked,
      built: new Map([['n:a', TOTAL]]),
      taken: ['Total'],
      pages,
      pageBoxes: new Map(),
      copy,
    }),
  );
  const make = (form: Parameters<typeof view.result.current.across.make>[0]) => {
    let said: string | null = null;
    act(() => {
      act(() => view.result.current.actions[DUPLICATE_FIELDS_ACROSS]!.run());
      said = view.result.current.across.make(form);
    });
    return said;
  };
  return { view, copy, make };
}

describe('usePdfFieldsAcrossPages', () => {
  it('asks on the selection page, among the pages and their labels', () => {
    const { view } = setUp();
    act(() => view.result.current.actions[DUPLICATE_FIELDS_ACROSS]!.run());
    expect(view.result.current.across).toMatchObject({
      asking: true,
      count: 3,
      current: 1,
      labels: ['i', null, null],
    });
  });

  it('is offered only with fields selected in a file of more than one page', () => {
    expect(setUp({ picked: [] }).view.result.current.actions).toEqual({});
    expect(setUp({ pages: PAGES.slice(0, 1) }).view.result.current.actions).toEqual({});
  });

  it('copies onto every page but its own, joined, written as one step on its own page', () => {
    const { view, copy, make } = setUp();
    expect(make({ pages: null, joined: true })).toBeNull();
    const [copies, from] = copy.mock.calls[0]!;
    expect(from).toBe(PAGES[1]!.name);
    expect(copies.map(({ name, page }) => [name, page])).toEqual([
      ['Total', PAGES[0]!.name],
      ['Total', PAGES[2]!.name],
    ]);
    expect(view.result.current.across.asking).toBe(false);
    expect(track).toHaveBeenCalledWith('Pdf', 'Duplicated', 'FieldsAcrossPages');
    expect(debugLog).toHaveBeenCalledWith(
      '[pdf] built-fields-spread pages=2 count=2 joined=yes page=2',
    );
  });

  it('names each its own on the pages chosen, where not joined', () => {
    const { copy, make } = setUp();
    expect(make({ pages: [2], joined: false })).toBeNull();
    expect(copy.mock.calls[0]![0].map(({ name, page }) => [name, page])).toEqual([
      ['Text 1', PAGES[2]!.name],
    ]);
    expect(debugLog).toHaveBeenCalledWith(
      '[pdf] built-fields-spread pages=1 count=1 joined=no page=2',
    );
  });

  it('refuses pages that are only its own, keeping the dialog', () => {
    const { view, copy, make } = setUp();
    expect(make({ pages: [1], joined: true })).toBe(PdfFieldsAcrossCopy.refused['own-page']);
    expect(copy).not.toHaveBeenCalled();
    expect(view.result.current.across.asking).toBe(true);
    expect(debugLog).toHaveBeenCalledWith('[pdf] field-refused reason=own-page');
  });

  it('says the file holds no more where the write is refused', () => {
    const { copy, make } = setUp();
    copy.mockReturnValueOnce(null);
    expect(make({ pages: null, joined: true })).toBe(PdfFieldsAcrossCopy.refused['too-many']);
  });
});
