import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FILE_TAB_MAX_BYTES, NAME_MAX_LENGTH } from '@livedoc/document';
import {
  PDF_COMBINE_MAX_BYTES,
  PDF_COMBINE_MAX_FILES,
  PDF_MAX_PAGES,
  type CombineSource,
} from '@livedoc/pdf-documents';
import {
  combineFilesAdmitted,
  combineMoved,
  combinePdfFiles,
  combinePlan,
  combineRowOf,
  combineRowPages,
  combineRowUnlocked,
  PdfCombineFilesCopy,
  pdfCombinedName,
  type CombineRow,
  type PdfCombineDeps,
} from './pdf-combine-files';
import { PDF_ARRIVAL_COPY } from './open-pdf-file';

// docs/specs/035-pdf-documents/organising-pages.md "Combining files".

const { track, debugLog } = vi.hoisted(() => ({ track: vi.fn(), debugLog: vi.fn() }));
vi.mock('@/lib/telemetry', () => ({ track }));
vi.mock('@/lib/debug-log', () => ({ debugLog }));

const BAKED = Uint8Array.of(9, 9);

const ownRow = (pages = 4): CombineRow => ({
  id: 'own',
  name: 'Contract',
  own: true,
  bytes: null,
  size: 1_000,
  pages,
  range: '',
  password: null,
  lock: null,
});

const fileRow = (
  id: string,
  pages: number | null = 2,
  extra: Partial<CombineRow> = {},
): CombineRow => ({
  id,
  name: id,
  own: false,
  bytes: Uint8Array.of(1),
  size: 1,
  pages,
  range: '',
  password: null,
  lock: pages === null ? { asks: 'open', wrong: false } : null,
  ...extra,
});

const depsOf = (overrides: Partial<PdfCombineDeps> = {}) => ({
  bake: vi.fn(async () => ({
    ok: true as const,
    kind: 'rewrite' as const,
    bytes: BAKED,
    fileName: 'Contract.pdf',
  })),
  combine: vi.fn(async (sources: readonly CombineSource[]) => ({
    ok: true as const,
    bytes: Uint8Array.of(7, 7, 7),
    pages: sources.reduce((sum, source) => sum + source.pages.length, 0),
    renamed: 0,
    bookmarks: sources.length,
  })),
  store: vi.fn(async () => ({ ok: true as const, documentId: 'doc-new' })),
  ...overrides,
});

beforeEach(() => {
  track.mockClear();
  debugLog.mockClear();
});

describe('combineFilesAdmitted', () => {
  it('admits files within the most files and bytes, saying why the others stay out', () => {
    const rows = [ownRow()];
    const { admitted, refusals } = combineFilesAdmitted(rows, [
      { name: 'a.pdf', size: 10 },
      { name: 'huge.pdf', size: FILE_TAB_MAX_BYTES + 1 },
      { name: 'b.pdf', size: 20 },
    ]);
    expect(admitted).toEqual([0, 2]);
    expect(refusals).toEqual([PdfCombineFilesCopy.tooLarge('huge.pdf')]);
    expect(PdfCombineFilesCopy.tooLarge('huge.pdf')).toBe(
      'huge.pdf is larger than 100 MB, the most LiveDoc holds for one file.',
    );
    expect(debugLog).toHaveBeenCalledWith('[pdf] combine-file-refused reason=file-too-large');
  });

  it('stops at PDF_COMBINE_MAX_FILES files, saying so once', () => {
    const rows = Array.from({ length: PDF_COMBINE_MAX_FILES - 1 }, (_, at) => fileRow(`f${at}`));
    const { admitted, refusals } = combineFilesAdmitted(rows, [
      { name: 'last.pdf', size: 1 },
      { name: 'over.pdf', size: 1 },
      { name: 'over2.pdf', size: 1 },
    ]);
    expect(admitted).toEqual([0]);
    expect(refusals).toEqual(['Combine takes at most 100 files.']);
  });

  it('stops at PDF_COMBINE_MAX_BYTES together', () => {
    const rows = [{ ...ownRow(), size: PDF_COMBINE_MAX_BYTES - 5 }];
    const { admitted, refusals } = combineFilesAdmitted(rows, [
      { name: 'small.pdf', size: 5 },
      { name: 'one-more.pdf', size: 1 },
    ]);
    expect(admitted).toEqual([0]);
    expect(refusals).toEqual(['Combine takes at most 500 MB of files at once.']);
  });
});

describe('combineRowOf', () => {
  const file = { name: 'scan.pdf', bytes: Uint8Array.of(1, 2) };

  it('is a row of the file read, every page chosen', () => {
    expect(combineRowOf('r1', file, { kind: 'read', pages: 3 }, 'scan')).toMatchObject({
      id: 'r1',
      name: 'scan',
      own: false,
      size: 2,
      pages: 3,
      range: '',
      lock: null,
    });
  });

  it('waits for the password a protected file asks', () => {
    expect(combineRowOf('r1', file, { kind: 'locked', asks: 'open' }, 'scan')).toMatchObject({
      pages: null,
      lock: { asks: 'open', wrong: false },
    });
  });

  it('refuses a file it cannot read, by its name', () => {
    expect(combineRowOf('r1', file, { kind: 'unreadable' }, 'scan')).toEqual({
      refused: "scan.pdf couldn't be read.",
    });
  });
});

describe('combineRowUnlocked', () => {
  it('reads the file once its password opens it', () => {
    expect(combineRowUnlocked(fileRow('s', null), 'pw', { kind: 'read', pages: 5 })).toMatchObject({
      pages: 5,
      password: 'pw',
      lock: null,
    });
  });

  it('is wrong where it still asks what it asked', () => {
    const row = combineRowUnlocked(fileRow('s', null), 'pw', { kind: 'locked', asks: 'open' });
    expect(row.lock).toEqual({ asks: 'open', wrong: true });
    expect(debugLog).toHaveBeenCalledWith('[pdf] combine-file-refused reason=wrong-password');
  });

  it('asks its permissions password next, not wrong, once its open password opened it', () => {
    const row = combineRowUnlocked(fileRow('s', null), 'pw', {
      kind: 'locked',
      asks: 'permissions',
    });
    expect(row.lock).toEqual({ asks: 'permissions', wrong: false });
  });
});

describe('combineMoved', () => {
  const rows = [fileRow('a'), fileRow('b'), fileRow('c')];

  it('moves a row one place up or down', () => {
    expect(combineMoved(rows, 'b', -1).map(({ id }) => id)).toEqual(['b', 'a', 'c']);
    expect(combineMoved(rows, 'b', 1).map(({ id }) => id)).toEqual(['a', 'c', 'b']);
  });

  it('leaves the rows as they are past either end', () => {
    expect(combineMoved(rows, 'a', -1).map(({ id }) => id)).toEqual(['a', 'b', 'c']);
    expect(combineMoved(rows, 'c', 1).map(({ id }) => id)).toEqual(['a', 'b', 'c']);
    expect(combineMoved(rows, 'x', 1).map(({ id }) => id)).toEqual(['a', 'b', 'c']);
  });
});

describe('combineRowPages', () => {
  it('chooses every page where the range is empty, else the range, each once in order', () => {
    expect(combineRowPages(fileRow('a', 3))).toEqual([0, 1, 2]);
    expect(combineRowPages(fileRow('a', 9, { range: '8, 1-3, 2' }))).toEqual([0, 1, 2, 7]);
    expect(combineRowPages(fileRow('a', 3, { range: '5' }))).toBeNull();
    expect(combineRowPages(fileRow('a', null))).toBeNull();
  });
});

describe('combinePlan', () => {
  it('waits for a second file', () => {
    expect(combinePlan([ownRow()])).toEqual({
      ok: false,
      reason: 'fewer',
      problem: 'Add another file to combine.',
    });
  });

  it('waits for a file locked', () => {
    expect(combinePlan([ownRow(), fileRow('s', null)])).toMatchObject({
      ok: false,
      reason: 'locked',
    });
  });

  it('says a range that is none under its row', () => {
    expect(combinePlan([ownRow(), fileRow('s', 2, { range: '3' })])).toEqual({
      ok: false,
      reason: 'range',
      problem: 'Pages like 1-3, 8, from 1 to 2.',
      row: 's',
    });
  });

  it('refuses more than PDF_MAX_PAGES pages', () => {
    expect(combinePlan([ownRow(PDF_MAX_PAGES), fileRow('s', 1)])).toMatchObject({
      ok: false,
      reason: 'too-many-pages',
      problem: 'A PDF holds at most 100,000 pages.',
    });
  });

  it('counts the pages it makes', () => {
    const plan = combinePlan([ownRow(4), fileRow('s', 9, { range: '2-3' })]);
    expect(plan).toEqual({
      ok: true,
      pages: 6,
      chosen: [
        [0, 1, 2, 3],
        [1, 2],
      ],
    });
    expect(PdfCombineFilesCopy.makes(6)).toBe('Makes a PDF document of 6 pages.');
  });
});

describe('pdfCombinedName', () => {
  it('names the combined document for the first file, within a name\u2019s length', () => {
    expect(pdfCombinedName('Contract')).toBe('Contract combined');
    expect(pdfCombinedName('  ')).toBe('Untitled PDF combined');
    expect(pdfCombinedName('x'.repeat(NAME_MAX_LENGTH)).length).toBeLessThanOrEqual(
      NAME_MAX_LENGTH,
    );
  });
});

describe('combinePdfFiles', () => {
  it('bakes this PDF, combines every file in order, and stores the result beside it', async () => {
    const deps = depsOf();
    const made = await combinePdfFiles([fileRow('Scan', 2, { password: 'pw' }), ownRow(3)], deps);
    expect(made).toEqual({ ok: true, documentId: 'doc-new', name: 'Scan combined' });
    expect(deps.combine).toHaveBeenCalledWith(
      [
        { bytes: Uint8Array.of(1), pages: [0, 1], title: 'Scan', password: 'pw', own: false },
        { bytes: BAKED, pages: [0, 1, 2], title: 'Contract', password: null, own: true },
      ],
      'Scan combined',
    );
    expect(deps.store).toHaveBeenCalledWith('Scan combined', Uint8Array.of(7, 7, 7));
    expect(track).toHaveBeenCalledWith('Pdf', 'Created', 'Combine');
    expect(debugLog).toHaveBeenCalledWith(
      expect.stringMatching(/^\[pdf\] combine files=2 pages=5 bytes=3 ms=\d+$/),
    );
  });

  it('makes nothing where the plan waits', async () => {
    const deps = depsOf();
    expect(await combinePdfFiles([ownRow()], deps)).toMatchObject({ ok: false, reason: 'fewer' });
    expect(deps.bake).not.toHaveBeenCalled();
    expect(debugLog).toHaveBeenCalledWith('[pdf] combine-refused reason=fewer');
  });

  it('says a bake refused as Download says it', async () => {
    const deps = depsOf({
      bake: vi.fn(async () => ({ ok: false as const, refusal: 'reopen' as const })),
    });
    const made = await combinePdfFiles([ownRow(), fileRow('s')], deps);
    expect(made).toMatchObject({ ok: false, reason: 'bake' });
    expect(deps.combine).not.toHaveBeenCalled();
  });

  it('names the file the engine could not combine', async () => {
    const deps = depsOf({ combine: vi.fn(async () => ({ ok: false as const, file: 1 })) });
    expect(await combinePdfFiles([ownRow(), fileRow('Scan')], deps)).toEqual({
      ok: false,
      reason: 'file',
      problem: "Scan couldn't be combined. Remove it, or try again.",
    });
  });

  it('refuses a result larger than LiveDoc holds, with its size, before it is stored', async () => {
    const deps = depsOf({
      combine: vi.fn(async () => ({
        ok: true as const,
        bytes: new Uint8Array(FILE_TAB_MAX_BYTES + 41_000_000),
        pages: 2,
        renamed: 0,
        bookmarks: 2,
      })),
    });
    expect(await combinePdfFiles([ownRow(), fileRow('s')], deps)).toEqual({
      ok: false,
      reason: 'too-large',
      problem: 'These pages would make a file of 141 MB, more than LiveDoc holds for one file.',
    });
    expect(deps.store).not.toHaveBeenCalled();
  });

  it('says the store\u2019s refusal by name', async () => {
    const deps = depsOf({
      store: vi.fn(async () => ({ ok: false as const, refusal: 'usage_exceeded' as const })),
    });
    expect(await combinePdfFiles([ownRow(), fileRow('s')], deps)).toEqual({
      ok: false,
      reason: 'usage_exceeded',
      problem: PDF_ARRIVAL_COPY.usage_exceeded,
    });
    expect(track).not.toHaveBeenCalled();
  });
});
