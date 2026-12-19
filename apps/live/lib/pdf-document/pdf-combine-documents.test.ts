import { describe, expect, it, vi } from 'vitest';
import type { TabSummary } from '@livedoc/api-schema';
import type { BlobKey, Tab } from '@livedoc/document';
import { PageName, PdfChange, PdfChangeset, PdfLiveChanges } from '@livedoc/pdf-documents';
import {
  browserCombineBake,
  combineDocumentKind,
  combineDocumentRowName,
  combineDocumentTabs,
  readCombineDocumentTabs,
  writeCombineDocument,
  type CombineDocumentDeps,
} from './pdf-combine-documents';

// docs/specs/035-pdf-documents/organising-pages.md "Combining files" (Add a LiveDoc document…), "Errors".

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
const loadDocument = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api/documents', () => ({ apiLoadDocument: loadDocument }));

const KEY = 'a'.repeat(64) as BlobKey;
const STORED = Uint8Array.of(1, 2, 3);
const BAKED = Uint8Array.of(4, 5);

const summary = (id: string, extra: Partial<TabSummary> = {}): TabSummary =>
  ({ id, name: id, ...extra }) as TabSummary;

const changed = () => {
  const doc = PdfLiveChanges.load();
  PdfChangeset.apply(doc, [PdfChange.turnPage(PageName.ofObject(3), null, 90)!]);
  return PdfLiveChanges.encode(doc);
};

function depsOf(extra: Partial<CombineDocumentDeps> = {}) {
  return {
    loadState: vi.fn(async () => ({
      update: PdfLiveChanges.encode(PdfLiveChanges.load()),
      stateVector: Uint8Array.of(0),
      storedFile: KEY,
    })),
    readBlob: vi.fn(async () => STORED.slice()),
    bake: vi.fn(async () => ({ ok: true as const, bytes: BAKED.slice() })),
    loadTab: vi.fn(async (): Promise<Tab | null> => ({ id: 'flow', name: 'Flow', elements: [] })),
    writeCanvas: vi.fn(async () => Uint8Array.of(7)),
    writeSpreadsheet: vi.fn(async (): Promise<Uint8Array<ArrayBuffer> | null> => Uint8Array.of(9)),
    ...extra,
  } satisfies CombineDocumentDeps;
}

const source = (tab: TabSummary) => ({ ownerId: 'ada', documentId: 'doc', tab });

describe('what may be combined', () => {
  it('takes a PDF tab and a Diagram or Event Storming tab, never a drawing tab, one outside the share or another kind', () => {
    const tabs = [
      summary('pdf', { kind: 'pdf' }),
      summary('flow'),
      summary('storm', { kind: 'event-storming' }),
      summary('drawing', { drawingOf: 'text' }),
      summary('hidden', { outOfScope: true }),
      summary('board', { kind: 'board' }),
      summary('form', { kind: 'form' }),
    ];
    expect(combineDocumentTabs({ tabs }).map((tab) => tab.id)).toEqual(['pdf', 'flow', 'storm']);
    expect(combineDocumentKind(tabs[0]!)).toBe('pdf');
    expect(combineDocumentKind(tabs[1]!)).toBe('canvas');
  });

  it('takes a spreadsheet as one, its first sheet standing for every sheet, and a sheet tab of no spreadsheet as none', () => {
    const sheets = [
      summary('s1', { kind: 'sheet' }),
      summary('s2', { kind: 'sheet' }),
      summary('drawing', { drawingOf: 's1' }),
    ];
    const workbook = {} as never;
    expect(combineDocumentTabs({ tabs: sheets, workbook }).map((tab) => tab.id)).toEqual(['s1']);
    expect(combineDocumentKind(sheets[0]!)).toBe('spreadsheet');
    expect(combineDocumentTabs({ tabs: [summary('flow'), ...sheets] }).map((t) => t.id)).toEqual([
      'flow',
    ]);
  });

  it('names a row for its document, and one of several tabs for both', () => {
    expect(combineDocumentRowName('Roadmap', 'Overview', false)).toBe('Roadmap');
    expect(combineDocumentRowName('Roadmap', 'Overview', true)).toBe('Roadmap, Overview');
    expect(combineDocumentRowName('  ', 'Overview', false)).toBe('Untitled');
  });
});

describe('readCombineDocumentTabs', () => {
  it("reads the tabs of the person's document that may be combined, or null where it cannot be read", async () => {
    loadDocument.mockResolvedValueOnce({
      tabs: [summary('flow'), summary('b', { kind: 'board' })],
    });
    expect((await readCombineDocumentTabs('ada', 'doc'))?.map((tab) => tab.id)).toEqual(['flow']);
    expect(loadDocument).toHaveBeenCalledWith('ada', 'doc');
    loadDocument.mockResolvedValueOnce(null);
    expect(await readCombineDocumentTabs('ada', 'gone')).toBeNull();
    loadDocument.mockRejectedValueOnce(new Error('offline'));
    expect(await readCombineDocumentTabs('ada', 'doc')).toBeNull();
  });
});

describe('writeCombineDocument', () => {
  it('joins a PDF document nobody changed as its stored file, no engine started', async () => {
    const deps = depsOf();
    const written = await writeCombineDocument(source(summary('pdf', { kind: 'pdf' })), deps);
    expect(written).toEqual({ ok: true, bytes: STORED, waiting: null });
    expect(deps.readBlob).toHaveBeenCalledWith(
      { ownerId: 'ada', documentId: 'doc', tabId: 'pdf', shareCode: null },
      KEY,
    );
    expect(deps.bake).not.toHaveBeenCalled();
  });

  it('joins a changed PDF document as its bake, every live change in it', async () => {
    const update = changed();
    const deps = depsOf({
      loadState: vi.fn(async () => ({ update, stateVector: Uint8Array.of(0), storedFile: KEY })),
    });
    const written = await writeCombineDocument(source(summary('pdf', { kind: 'pdf' })), deps);
    expect(written).toEqual({ ok: true, bytes: BAKED, waiting: null });
    expect(deps.bake).toHaveBeenCalledWith(expect.objectContaining({ stored: STORED }), null);
  });

  it('holds the bake of a protected PDF document until its password, joining its stored file meanwhile', async () => {
    const update = changed();
    const deps = depsOf({
      loadState: vi.fn(async () => ({ update, stateVector: Uint8Array.of(0), storedFile: KEY })),
      bake: vi.fn(async () => ({ ok: false as const, reason: 'password' as const })),
    });
    const written = await writeCombineDocument(source(summary('pdf', { kind: 'pdf' })), deps);
    expect(written).toMatchObject({ ok: true, bytes: STORED, waiting: { stored: STORED } });
  });

  it('refuses a PDF document whose bake is refused, and one whose state cannot be read', async () => {
    const update = changed();
    const unwritten = depsOf({
      loadState: vi.fn(async () => ({ update, stateVector: Uint8Array.of(0), storedFile: KEY })),
      bake: vi.fn(async () => ({ ok: false as const, reason: 'unwritten' as const })),
    });
    const pdf = source(summary('pdf', { kind: 'pdf' }));
    expect(await writeCombineDocument(pdf, unwritten)).toEqual({ ok: false, reason: 'unwritten' });
    const unread = depsOf({ loadState: vi.fn(async () => Promise.reject(new Error('403'))) });
    expect(await writeCombineDocument(pdf, unread)).toEqual({ ok: false, reason: 'unread' });
  });

  it('writes a canvas tab as Download as PDF does, and refuses one that cannot be read or written', async () => {
    const deps = depsOf();
    const flow = source(summary('flow'));
    expect(await writeCombineDocument(flow, deps)).toEqual({
      ok: true,
      bytes: Uint8Array.of(7),
      waiting: null,
    });
    expect(deps.writeCanvas).toHaveBeenCalledWith(expect.objectContaining({ id: 'flow' }), flow);
    expect(await writeCombineDocument(flow, depsOf({ loadTab: vi.fn(async () => null) }))).toEqual({
      ok: false,
      reason: 'unread',
    });
    const broken = depsOf({ writeCanvas: vi.fn(async () => Promise.reject(new Error('2d'))) });
    expect(await writeCombineDocument(flow, broken)).toEqual({ ok: false, reason: 'unwritten' });
  });

  it('writes a spreadsheet as its Download > PDF does, unread where it cannot be read, unwritten where it makes none', async () => {
    const sheet = source(summary('s1', { kind: 'sheet' }));
    const deps = depsOf();
    expect(await writeCombineDocument(sheet, deps)).toEqual({
      ok: true,
      bytes: Uint8Array.of(9),
      waiting: null,
    });
    expect(deps.writeSpreadsheet).toHaveBeenCalledWith(sheet);
    const none = depsOf({ writeSpreadsheet: vi.fn(async () => null) });
    expect(await writeCombineDocument(sheet, none)).toEqual({ ok: false, reason: 'unwritten' });
    const gone = depsOf({ writeSpreadsheet: vi.fn(async () => Promise.reject(new Error('404'))) });
    expect(await writeCombineDocument(sheet, gone)).toEqual({ ok: false, reason: 'unread' });
  });

  it('reads nothing of a tab that may not be combined', async () => {
    const deps = depsOf();
    expect(await writeCombineDocument(source(summary('b', { kind: 'board' })), deps)).toEqual({
      ok: false,
      reason: 'unread',
    });
    expect(deps.loadTab).not.toHaveBeenCalled();
  });
});

describe('browserCombineBake', () => {
  const waiting = { stored: STORED, update: Uint8Array.of(0), pictures: new Map() };
  const engineOf = (opened: unknown[], baked: unknown = { ok: true, bytes: BAKED }) => {
    const answers = [...opened];
    return {
      open: vi.fn(async (_bytes: Uint8Array) => answers.shift() as never),
      unlock: vi.fn(async () => answers.shift() as never),
      bake: vi.fn(async () => baked as never),
      close: vi.fn(async () => {}),
    };
  };
  const READ = { ok: true, pages: [], document: {} };
  const ASKS = { ok: false, needsPassword: true };

  it('bakes in an engine of its own, closed once it has answered, the stored file kept', async () => {
    const engine = engineOf([READ]);
    expect(await browserCombineBake(() => engine)(waiting, null)).toEqual({
      ok: true,
      bytes: BAKED,
    });
    expect(engine.open.mock.calls[0]![0]).not.toBe(STORED);
    expect(engine.close).toHaveBeenCalled();
  });

  it('asks for the password it needs, then unlocks with it', async () => {
    const asks = engineOf([ASKS]);
    expect(await browserCombineBake(() => asks)(waiting, null)).toEqual({
      ok: false,
      reason: 'password',
    });
    expect(asks.close).toHaveBeenCalled();
    const given = engineOf([ASKS, READ]);
    expect(await browserCombineBake(() => given)(waiting, 'pw')).toEqual({
      ok: true,
      bytes: BAKED,
    });
    expect(given.unlock).toHaveBeenCalledWith('pw');
    const wrong = engineOf([ASKS, { ...ASKS, wrong: true }]);
    expect(await browserCombineBake(() => wrong)(waiting, 'no')).toEqual({
      ok: false,
      reason: 'password',
    });
  });

  it('says a file it cannot open or bake is not written', async () => {
    const refused = engineOf([{ ok: false, refusal: 'not-a-pdf' }]);
    expect(await browserCombineBake(() => refused)(waiting, null)).toEqual({
      ok: false,
      reason: 'unwritten',
    });
    const bakeRefused = engineOf([READ], { ok: false, refusal: 'failed' });
    expect(await browserCombineBake(() => bakeRefused)(waiting, null)).toEqual({
      ok: false,
      reason: 'unwritten',
    });
    const thrown = engineOf([READ]);
    thrown.bake.mockRejectedValue(new Error('worker'));
    expect(await browserCombineBake(() => thrown)(waiting, null)).toEqual({
      ok: false,
      reason: 'unwritten',
    });
    expect(thrown.close).toHaveBeenCalled();
  });
});
