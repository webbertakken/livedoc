// A sheet's inputs read for its search text (docs/specs/013-workspace/content-search.md "What is searched"): a page
// that cannot be read ends that sheet's text, said in the log, and the next sheet is still read.
import { describe, expect, it, vi } from 'vitest';
import type { DocumentEnv } from '../types';
import type { RowPage } from './sheet-pages';
import type { SheetHead } from './sheets';

const { readRowPage, sheetHeadsByIds } = vi.hoisted(() => ({
  readRowPage: vi.fn<(...args: unknown[]) => Promise<RowPage | 'busy' | null>>(),
  sheetHeadsByIds: vi.fn<(...args: unknown[]) => Promise<SheetHead[]>>(),
}));
vi.mock('./sheet-pages', async (actual) => ({
  ...(await actual<typeof import('./sheet-pages')>()),
  readRowPage,
}));
vi.mock('./sheets', async (actual) => ({
  ...(await actual<typeof import('./sheets')>()),
  sheetHeadsByIds,
}));

const { readSheetSearchInputs } = await import('./sheet-search-inputs');

const head = (id: string) =>
  ({ id, rev: 1, layout: { rows: ['r1'], cols: ['c1'] } }) as unknown as SheetHead;

describe('readSheetSearchInputs', () => {
  it('ends a sheet whose page cannot be read, and reads the next', async () => {
    sheetHeadsByIds.mockResolvedValue([head('busy'), head('gone'), head('fine')]);
    readRowPage
      .mockResolvedValueOnce('busy')
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        head: head('fine'),
        span: { from: 0, to: 1 },
        cells: [
          { sheet_id: 'fine', row_id: 'r1', col_id: 'c1', input: '{"s":"Rent"}' },
        ] as RowPage['cells'],
      });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'info').mockImplementation(() => {});

    const inputs = await readSheetSearchInputs({} as DocumentEnv, 'd', ['busy', 'gone', 'fine']);

    expect(inputs).toEqual(['Rent']);
    expect(warn).toHaveBeenCalledWith('[search] sheet.inputs.unread', {
      sheetId: 'busy',
      from: 0,
      page: 'busy',
    });
    expect(warn).toHaveBeenCalledWith('[search] sheet.inputs.unread', {
      sheetId: 'gone',
      from: 0,
      page: null,
    });
  });
});
