import { describe, expect, it } from 'vitest';
import type { OverviewView } from '@livedoc/api-schema';
import type { RemoteFact } from '../remote';
import type { SyncRecord } from '../sync-record';
import type { RecordRead } from '../sync-records';
import { planNative, type NativeDoc, type NativePlanInput } from './native-plan';
import { nameProblemText } from './portable-name';
import { SPREADSHEET_ADAPTER } from './spreadsheet-adapter';
import { TEXT_DOCUMENT_ADAPTER } from './text-document-adapter';

// The blueprint's state table (plans/0026 Phase 1; native-files.md "Sync states"), row by row, on the pure plan.

const HASH = `sha256:${'aa'.repeat(32)}`;
const OTHER = `sha256:${'bb'.repeat(32)}`;

const readable = (rev: number, tabId = 'w'): RemoteFact => {
  const overview: OverviewView = {
    document: { id: 'd', name: 'Plan', savedAt: 1, tabs: 1 },
    tabs: [
      {
        outOfScope: false,
        view: 'overview',
        tab: { id: tabId, ref: tabId, name: 'Plan', kind: 'text-document' },
        elements: 0,
        counts: { boxes: 0, frames: 0, lanes: 0, arrows: 0 },
        hidden: 0,
        unknown: 0,
        threads: { open: 0, total: 0 },
        rev,
      },
    ],
    elision: null,
  };
  return { kind: 'readable', overview, envelope: null };
};

const record = (over: Partial<SyncRecord> = {}): RecordRead => ({
  kind: 'valid',
  record: { path: 'Plan.fodt', document: 'd', tab: 'w', rev: 3, hash: HASH, ...over },
});

const doc = (over: Partial<NativeDoc> = {}): NativeDoc => ({
  documentId: 'd',
  name: 'Plan',
  folderPath: [],
  adapter: TEXT_DOCUMENT_ADAPTER,
  tabId: 'w',
  hold: null,
  fact: readable(3),
  covered: true,
  record: record(),
  extension: '.fodt',
  ...over,
});

const plan = (over: Partial<NativePlanInput>) =>
  planNative({
    level: 'files',
    docs: [doc()],
    records: new Map(),
    hashes: new Map([['Plan.fodt', HASH]]),
    scope: null,
    takes: new Map(),
    ...over,
  });

describe('planNative at files', () => {
  it('is in step while the record, the file and the revision agree', () => {
    expect(plan({}).actions).toEqual([
      { kind: 'native-none', documentId: 'd', name: 'Plan', path: 'Plan.fodt', tabId: 'w', rev: 3 },
    ]);
  });

  it('rewrites the file when the native tab changed, though the revision did not', () => {
    const { actions } = plan({ docs: [doc({ tabId: 'w2', fact: readable(3, 'w2') })] });
    expect(actions[0]).toMatchObject({ kind: 'native-write', reason: 'behind', from: null });
  });

  it('keeps a spreadsheet in step when another of its sheet tabs is the native one: its file holds them all', () => {
    const sheets = doc({
      adapter: SPREADSHEET_ADAPTER,
      tabId: 'w2',
      fact: readable(1, 'w2'),
      rev: 3,
      record: record({ path: 'Plan.fods' }),
      extension: '.fods',
    });
    const { actions } = plan({ docs: [sheets], hashes: new Map([['Plan.fods', HASH]]) });
    expect(actions[0]).toMatchObject({ kind: 'native-none', rev: 3 });
  });

  it('keeps transient, unreadable and gone documents as the mirror flow does', () => {
    const transient: RemoteFact = { kind: 'transient', failure: 'busy', exit: 7, reason: '503' };
    expect(plan({ docs: [doc({ fact: transient })] }).actions).toEqual([
      { kind: 'transient', documentId: 'd', name: 'Plan', failure: 'busy', exit: 7, reason: '503' },
    ]);
    expect(plan({ docs: [doc({ fact: { kind: 'unreadable' } })] }).actions).toEqual([
      { kind: 'report', reason: 'unreadable', documentId: 'd', path: 'Plan.fodt' },
    ]);
    expect(
      plan({ docs: [doc({ fact: { kind: 'unreadable' }, record: undefined })] }).actions[0],
    ).toMatchObject({ path: null });
    // Outside the link with only a partial record: the record goes, no file is known.
    const partial: RecordRead = { kind: 'partial', path: '.livedoc/main/d.json', reason: 'json' };
    expect(plan({ docs: [doc({ covered: false, record: partial })] }).actions).toEqual([
      { kind: 'native-remove', documentId: 'd', name: 'Plan', path: null, reason: 'outside' },
    ]);
    // Gone with no record at all: nothing to do.
    expect(plan({ docs: [doc({ covered: false, record: undefined })] }).actions).toEqual([]);
  });

  it('refuses a move onto a file it did not write, and moves a case-only rename onto its own file', () => {
    const renamed = doc({ name: 'Roadmap' });
    const occupied = plan({
      docs: [renamed],
      hashes: new Map([
        ['Plan.fodt', HASH],
        ['Roadmap.fodt', OTHER],
      ]),
    });
    expect(occupied.actions).toEqual([
      {
        kind: 'refuse',
        documentId: 'd',
        path: 'Plan.fodt',
        reason: 'occupied',
        detail: 'Roadmap.fodt',
        native: true,
      },
    ]);
    const cased = plan({
      docs: [doc({ name: 'PLAN' })],
      hashes: new Map([
        ['Plan.fodt', HASH],
        ['PLAN.fodt', HASH],
      ]),
    });
    expect(cased.actions[0]).toMatchObject({
      kind: 'native-write',
      path: 'PLAN.fodt',
      from: 'Plan.fodt',
    });
  });

  it('holds back a document whose folder cannot be a directory, and one whose name cannot be a file name', () => {
    const hold = { folder: 'Plans/CON', fix: 'a name Windows reserves: rename it' };
    expect(plan({ docs: [doc({ hold, record: undefined })] }).actions).toEqual([
      {
        kind: 'held',
        documentId: 'd',
        name: 'Plan',
        path: 'Plans/CON',
        broken: 'folder',
        message: hold.fix,
      },
    ]);
    expect(plan({ docs: [doc({ name: 'Plan.' })] }).actions).toEqual([
      {
        kind: 'held',
        documentId: 'd',
        name: 'Plan.',
        path: 'Plan.fodt',
        broken: 'name',
        message: 'remove the trailing dot',
      },
    ]);
  });

  it('acts only on the documents and files a narrowed pass names', () => {
    const narrowed = (documents: string[], paths: string[]) =>
      plan({ scope: { documents: new Set(documents), paths: new Set(paths) } }).actions.length;
    expect(narrowed([], [])).toBe(0);
    expect(narrowed(['d'], [])).toBe(1);
    expect(narrowed([], ['Plan.fodt'])).toBe(1);
  });
});

describe('planNative below files', () => {
  it('removes each record’s file, keeps a changed one, and skips partial records and other passes’ documents', () => {
    const records = new Map<string, RecordRead>([
      ['d', record()],
      ['e', record({ document: 'e', path: 'E.docx' })],
      ['f', record({ document: 'f', path: 'F.fodt' })],
      ['g', { kind: 'partial', path: '.livedoc/main/g.json', reason: 'json' }],
    ]);
    const hashes = new Map<string, string | null>([
      ['Plan.fodt', HASH],
      ['E.docx', OTHER],
      ['F.fodt', null],
    ]);
    expect(
      planNative({ level: 'index', docs: [], records, hashes, scope: null, takes: new Map() })
        .actions,
    ).toEqual([
      {
        kind: 'native-remove',
        documentId: 'd',
        name: 'Plan.fodt',
        path: 'Plan.fodt',
        reason: 'lowered',
      },
      {
        kind: 'refuse',
        documentId: 'e',
        path: 'E.docx',
        reason: 'lowered-changed',
        detail: 'index',
        native: true,
      },
      { kind: 'native-remove', documentId: 'f', name: 'F.fodt', path: null, reason: 'lowered' },
    ]);
    const scope = { documents: new Set(['f']), paths: new Set<string>() };
    expect(
      planNative({ level: 'none', docs: [], records, hashes, scope, takes: new Map() }).actions,
    ).toHaveLength(1);
  });
});

describe('nameProblemText', () => {
  it('names the fix of each problem', () => {
    expect(nameProblemText({ kind: 'ending', character: ' ' })).toBe('remove the trailing space');
    expect(nameProblemText({ kind: 'ending', character: '.' })).toBe('remove the trailing dot');
    expect(nameProblemText({ kind: 'character', character: '?' })).toBe('remove ?');
    expect(nameProblemText({ kind: 'reserved' })).toBe('a name Windows reserves: rename it');
  });
});

describe('planNative, a file changed here', () => {
  const changed = { hashes: new Map([['Plan.fodt', OTHER]]) };
  const write = {
    documentId: 'd',
    name: 'Plan',
    tabId: 'w',
    extension: '.fodt',
    adapter: 'text-document',
  };

  it('sends it whole from the record’s revision when only the file moved', () => {
    expect(plan(changed).actions).toEqual([
      {
        kind: 'native-send',
        ...write,
        reason: 'ahead',
        path: 'Plan.fodt',
        from: 'Plan.fodt',
        baseRev: 3,
        rev: { from: 3, to: 3 },
      },
    ]);
    expect(plan(changed).states.get('d')).toBe('ahead');
  });

  it('merges it when LiveDoc moved too, unless one side is taken', () => {
    const both = { ...changed, docs: [doc({ fact: readable(4) })] };
    expect(plan(both).actions).toEqual([
      {
        kind: 'native-merge',
        ...write,
        path: 'Plan.fodt',
        from: 'Plan.fodt',
        hash: HASH,
        rev: { from: 3, to: 4 },
      },
    ]);
    expect(plan({ ...both, takes: new Map([['Plan.fodt', 'file']]) }).actions).toEqual([
      expect.objectContaining({
        kind: 'native-send',
        reason: 'take',
        baseRev: null,
        rev: { from: 3, to: 4 },
      }),
    ]);
    expect(plan({ ...both, takes: new Map([['Plan.fodt', 'livedoc']]) }).actions).toEqual([
      {
        kind: 'native-write',
        ...write,
        reason: 'take',
        path: 'Plan.fodt',
        from: null,
        rev: { from: 3, to: 4 },
      },
    ]);
  });

  // files-print-and-sync.md "Repository sync": a kind changed whole (a PDF) has no merge; both changed is a conflict,
  // nothing sent or written, until a side is taken.
  it('refuses it as a conflict when both moved and its kind merges nothing', () => {
    const whole = { ...TEXT_DOCUMENT_ADAPTER, merge: undefined };
    const both = { ...changed, docs: [doc({ adapter: whole, fact: readable(4) })] };
    expect(plan(both).actions).toEqual([
      {
        kind: 'refuse',
        documentId: 'd',
        path: 'Plan.fodt',
        reason: 'conflict',
        detail: null,
        native: true,
      },
    ]);
    expect(plan(both).states.get('d')).toBe('diverged');
    expect(plan({ ...both, takes: new Map([['Plan.fodt', 'file']]) }).actions).toEqual([
      expect.objectContaining({ kind: 'native-send', reason: 'take' }),
    ]);
  });

  it('takes LiveDoc’s bytes at a new path when the document was renamed meanwhile', () => {
    const renamed = { ...changed, docs: [doc({ name: 'Roadmap', fact: readable(4) })] };
    expect(plan({ ...renamed, takes: new Map([['Plan.fodt', 'livedoc']]) }).actions).toEqual([
      expect.objectContaining({
        kind: 'native-write',
        reason: 'take',
        path: 'Roadmap.fodt',
        from: 'Plan.fodt',
      }),
    ]);
  });

  it('says a take no changed file holds', () => {
    expect(
      plan({
        takes: new Map([
          ['Plan.fodt', 'file'],
          ['Else.fodt', 'livedoc'],
        ]),
      }).actions,
    ).toEqual([
      expect.objectContaining({ kind: 'native-none' }),
      { kind: 'report', reason: 'take-unused', documentId: null, path: 'Plan.fodt' },
      { kind: 'report', reason: 'take-unused', documentId: null, path: 'Else.fodt' },
    ]);
  });

  it('refuses a changed file whose new name another file holds', () => {
    const renamed = {
      hashes: new Map([
        ['Plan.fodt', OTHER],
        ['Roadmap.fodt', HASH],
      ]),
      docs: [doc({ name: 'Roadmap' })],
    };
    expect(plan(renamed).actions).toEqual([
      {
        kind: 'refuse',
        documentId: 'd',
        path: 'Plan.fodt',
        reason: 'occupied',
        detail: 'Roadmap.fodt',
        native: true,
      },
    ]);
  });
});
