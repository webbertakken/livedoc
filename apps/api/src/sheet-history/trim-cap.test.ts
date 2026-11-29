import { beforeEach, describe, expect, it, vi } from 'vitest';
import { workbookKit, type WorkbookKit } from '../routes/workbook-test-kit';
import { maintainSheetHistory } from './trim';
import { listVersions, nameCurrentVersion, takeVersionNow } from './versions';

// docs/specs/029-sheets/sheet-store.md "Trimming": the cap (D547) and a write too large to keep (D548), at sizes a
// test can reach.
vi.mock('@livedoc/sheets', async (original) => ({
  ...(await original<typeof import('@livedoc/sheets')>()),
  SHEET_HISTORY_MAX_BYTES: 600,
  // 8 cells' worth at 79 bytes: a deletion taking more is too large.
  SHEET_HISTORY_WRITE_MAX_BYTES: 8 * 79,
}));

let kit: WorkbookKit;
let rows: string[], c0: string;
const env = () => kit.sql.env;
const WEBBER = { id: 'k-webber', name: 'Webber', color: '#3b82f6' };
const auto = () =>
  takeVersionNow(
    env(),
    'book',
    { kind: 'automatic', name: null, by: null, restoredFrom: null },
    Date.now(),
  );

beforeEach(async () => {
  kit = workbookKit();
  rows = kit.layout.rows;
  [c0] = kit.layout.cols as [string];
  await kit.call({
    path: '',
    body: kit.document(
      'book',
      true,
      rows.map((r, n) => ({ r, c: c0, i: { n } })),
    ),
  });
});

describe('the cap', () => {
  it('drops the oldest versions, automatic before named, and says it was trimmed', async () => {
    await kit.write('book', { kind: 'cells', cells: [{ r: rows[0]!, c: c0, i: { n: 100 } }] });
    const named = await nameCurrentVersion(env(), 'book', 'Keep', WEBBER, Date.now());
    for (let n = 0; n < 6; n++) {
      await kit.write('book', {
        kind: 'cells',
        cells: rows.map((r) => ({ r, c: c0, i: { s: `value ${n} ${'x'.repeat(20)}` } })),
      });
      await auto();
    }
    await maintainSheetHistory(env(), 'book', Date.now());
    const { versions, trimmed } = await listVersions(env(), 'book');
    expect(trimmed).toEqual({ at: expect.any(Number), why: 'cap' });
    const bytes = kit.sql.sql
      .prepare("SELECT bytes FROM sheet_history_stamp WHERE document_id = 'book'")
      .get() as { bytes: number };
    expect(bytes.bytes).toBeLessThanOrEqual(600);
    // Every automatic version went before the named one did.
    if (versions.some((v) => v.kind === 'automatic'))
      expect(versions.map((v) => v.id)).toContain('id' in named ? named.id : '');
  });
});

describe('a write too large to keep', () => {
  it('cuts the history before it and records nothing of it', async () => {
    await kit.write('book', { kind: 'cells', cells: [{ r: rows[0]!, c: c0, i: { n: 100 } }] });
    await nameCurrentVersion(env(), 'book', 'Gone', WEBBER, Date.now());
    const res = await kit.write('book', {
      kind: 'layout',
      changes: [{ k: 'deleteRows', ids: rows.slice(0, 9) }],
    });
    expect(res.status).toBe(200);
    const { versions, trimmed } = await listVersions(env(), 'book');
    expect(versions).toEqual([]);
    expect(trimmed).toEqual({ at: expect.any(Number), why: 'write_too_large' });
    expect(
      kit.sql.sql
        .prepare("SELECT count(*) AS n FROM sheet_history_cells WHERE document_id = 'book'")
        .get(),
    ).toEqual({ n: 0 });
    // Recording again: the next write is kept.
    await kit.write('book', { kind: 'cells', cells: [{ r: rows[9]!, c: c0, i: { n: 1 } }] });
    expect(
      kit.sql.sql
        .prepare("SELECT count(*) AS n FROM sheet_history_cells WHERE document_id = 'book'")
        .get(),
    ).toEqual({ n: 1 });
  });

  it('keeps a deletion under the limit', async () => {
    await kit.write('book', {
      kind: 'layout',
      changes: [{ k: 'deleteRows', ids: rows.slice(0, 2) }],
    });
    const { trimmed } = await listVersions(env(), 'book');
    expect(trimmed).toBeNull();
    expect(
      kit.sql.sql
        .prepare("SELECT count(*) AS n FROM sheet_history_cells WHERE document_id = 'book'")
        .get(),
    ).toEqual({ n: 2 });
  });
});
