import { beforeEach, describe, expect, it } from 'vitest';
import { SHEET_AUTO_VERSIONS_MAX, SHEET_VERSION_KEEP_ALL_DAYS } from '@livedoc/sheets';
import { workbookKit, type WorkbookKit } from '../routes/workbook-test-kit';
import { readVersion, type VersionDelta } from './read';
import { maintainSheetHistory, versionsToThin } from './trim';
import { listVersions, takeVersionNow } from './versions';
import { runSheetExpiry } from '../sheet-sweep';

// docs/specs/029-sheets/sheet-store.md "Trimming": thinning (D546) keeps every kept version reading whole, and a
// sheet deleted for good records nothing.

const DAY_MS = 24 * 60 * 60 * 1000;
let kit: WorkbookKit;
let r0: string, r1: string, c0: string;
const env = () => kit.sql.env;

const mark = (id: string, kind: 'automatic' | 'named', takenAt: number, seq: number) => ({
  id,
  seq,
  kind,
  taken_at: takenAt,
  editors: '[]',
});

// A version's delta with its cells in a fixed order, to compare before and after.
const sorted = (d: VersionDelta | null) =>
  d && {
    ...d,
    sheets: Object.fromEntries(
      Object.entries(d.sheets).map(([id, s]) => [
        id,
        { ...s, cells: [...s.cells].sort((a, b) => `${a.r}${a.c}`.localeCompare(`${b.r}${b.c}`)) },
      ]),
    ),
  };

const put = (n: number, r = r0) =>
  kit.write('book', { kind: 'cells', cells: [{ r, c: c0, i: { n } }] });
const auto = (at: number) =>
  takeVersionNow(
    env(),
    'book',
    { kind: 'automatic', name: null, by: null, restoredFrom: null },
    at,
  );

beforeEach(async () => {
  kit = workbookKit();
  [r0, r1] = kit.layout.rows as [string, string];
  [c0] = kit.layout.cols as [string];
  await kit.call({ path: '', body: kit.document('book', true, [{ r: r0, c: c0, i: { n: 0 } }]) });
});

describe('which versions thinning drops', () => {
  const now = 100 * DAY_MS;
  const old = now - (SHEET_VERSION_KEEP_ALL_DAYS + 2) * DAY_MS;

  it('keeps the newest automatic version of each old day, every named one and every recent one', () => {
    const all = [
      mark('a', 'automatic', old, 1),
      mark('b', 'named', old + 1, 2),
      mark('c', 'automatic', old + 2, 3),
      mark('d', 'automatic', now - DAY_MS, 4),
      mark('e', 'automatic', now - DAY_MS + 1, 5),
    ];
    expect(versionsToThin(all, now).map((v) => v.id)).toEqual(['a']);
  });

  it('drops the oldest automatic versions past the most kept', () => {
    const all = Array.from({ length: SHEET_AUTO_VERSIONS_MAX + 2 }, (_, i) =>
      mark(`v${i}`, 'automatic', now - 1000 + i, i + 1),
    );
    expect(versionsToThin(all, now).map((v) => v.id)).toEqual(['v0', 'v1']);
  });
});

describe('thinning a spreadsheet history', () => {
  it('keeps every kept version reading as it did, and one record a cell in the span', async () => {
    const now = Date.now();
    const old = now - (SHEET_VERSION_KEEP_ALL_DAYS + 2) * DAY_MS;
    await put(1);
    const first = (await auto(old - DAY_MS))!;
    await put(2);
    await put(3, r1);
    const thinned = (await auto(old + 1))!;
    await put(4);
    await put(5);
    const kept = (await auto(old + 2))!;
    await put(6);
    const before = await Promise.all([first, kept].map((id) => readVersion(env(), 'book', id)));
    const records = () =>
      kit.sql.sql.prepare('SELECT count(*) AS n FROM sheet_history_cells').get() as { n: number };
    const was = records().n;

    await maintainSheetHistory(env(), 'book', now);

    const { versions } = await listVersions(env(), 'book');
    expect(versions.map((v) => v.id)).toEqual([kept, first]);
    const after = await Promise.all([first, kept].map((id) => readVersion(env(), 'book', id)));
    expect(after.map(sorted)).toEqual(before.map(sorted));
    // r0 had three records between `first` and `kept` (by 2, 4, 5): one is left.
    expect(records().n).toBe(was - 2);
    expect(thinned).not.toBe(kept);
  });
});

describe('a sheet deleted for good', () => {
  it('records nothing, and takes its records with it', async () => {
    await put(1);
    kit.sql.sql.exec(
      "UPDATE sheets SET unreferenced_since = 1 WHERE document_id = 'book' AND id = 'bookSheet'",
    );
    await runSheetExpiry(env(), SHEET_VERSION_KEEP_ALL_DAYS * DAY_MS * 10);
    expect(
      kit.sql.sql
        .prepare("SELECT count(*) AS n FROM sheet_history_cells WHERE document_id = 'book'")
        .get(),
    ).toEqual({ n: 0 });
    expect(
      kit.sql.sql
        .prepare("SELECT recording FROM sheet_history_stamp WHERE document_id = 'book'")
        .get(),
    ).toEqual({ recording: 1 });
  });
});
