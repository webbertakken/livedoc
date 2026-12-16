import { describe, expect, it } from 'vitest';
import type { Folder } from '@livedoc/api-schema';
import { parseLinkFile } from '../link-file';
import type { SyncRecord } from '../sync-record';
import type { AdoptCandidate } from './adopt-plan';
import type { NativeAdapter } from './native-adapter';
import type { NativeDoc } from './native-plan';
import { planMoves, type MoveInput } from './move-plan';
import { pathKey } from './native-paths';
import { nameProblemOf, nameProblemText } from './portable-name';
import { TEXT_DOCUMENT_ADAPTER } from './text-document-adapter';

// docs/specs/027-repositories/native-files.md "Renames and moves" (In the repository, Both sides); the blueprint's
// Phase 4a: a recorded file missing and an unrecorded file of equal bytes are one move, judged as adopting judges a
// path; ties, other kinds and held paths move nothing.

const link = parseLinkFile(
  '[covers]\nfolder = "top"\n[mirror]\nlevel = "files"\ndir = "docs"\n',
  '/repo/livedoc.toml',
);
const HASH = `sha256:${'aa'.repeat(32)}`;
const OTHER = `sha256:${'bb'.repeat(32)}`;

const folder = (id: string, name: string, parentId: string | null): Folder => ({
  id,
  name,
  parentId,
  teamId: null,
  ownerId: 'o',
  createdAt: 0,
  updatedAt: 0,
  remarkableSync: false,
});
const folders = [folder('top', 'Top', null), folder('specs', 'Specs', 'top')];

const doc = (id: string, name: string, over: Partial<NativeDoc> = {}): NativeDoc => ({
  documentId: id,
  name,
  folderPath: [],
  adapter: TEXT_DOCUMENT_ADAPTER,
  tabId: `${id}-w`,
  hold: null,
  fact: { kind: 'unreadable' },
  covered: true,
  record: undefined,
  extension: '.fodt',
  ...over,
});
const record = (id: string, path: string, hash = HASH): SyncRecord => ({
  path,
  document: id,
  tab: `${id}-w`,
  rev: 3,
  hash,
});
const missing = (id: string, name: string, path: string, over: Partial<NativeDoc> = {}) => ({
  doc: doc(id, name, over),
  record: record(id, path),
  rev: 3,
});
const file = (path: string, hash = HASH, adapter: NativeAdapter | null = TEXT_DOCUMENT_ADAPTER) =>
  ({ path, ignored: null, adapter, hash }) satisfies AdoptCandidate;

const ambiguous = (id: string, path: string, files: string[], shared: boolean) => ({
  kind: 'report',
  reason: 'move-ambiguous',
  documentId: id,
  path,
  files,
  shared,
});

const plan = (over: Partial<MoveInput>) => {
  const input: MoveInput = {
    link,
    missing: [missing('d', 'Plan', 'Plan.fodt')],
    candidates: [],
    alike: new Map(),
    coveredFolderId: 'top',
    tree: { teamId: null, folders },
    claimed: new Map([[pathKey('Plan.fodt'), 'Plan.fodt']]),
    present: new Map(),
    ...over,
  };
  return planMoves({
    ...input,
    present:
      over.present ?? new Map(input.candidates.map((c) => [pathKey(c.path), c.path] as const)),
  });
};

const move = (over: Record<string, unknown>) => ({
  kind: 'native-move',
  documentId: 'd',
  name: 'Plan',
  path: 'Plan.fodt',
  from: 'Plan.fodt',
  was: 'Plan.fodt',
  tabId: 'd-w',
  extension: '.fodt',
  adapter: 'text-document',
  hash: HASH,
  recordHash: HASH,
  rename: null,
  refile: null,
  kept: false,
  rev: { from: 3, to: 3 },
  ...over,
});

describe('planMoves', () => {
  it('pairs a missing record with the one file of equal bytes: renamed and refiled into its folder', () => {
    const { actions, paired, judged } = plan({ candidates: [file('Specs/New/Brief.fodt')] });
    expect(actions).toEqual([
      move({
        name: 'Brief',
        path: 'Specs/New/Brief.fodt',
        from: 'Specs/New/Brief.fodt',
        rename: 'Brief',
        refile: { placement: { teamId: null, folderId: 'specs' }, create: ['New'] },
      }),
    ]);
    expect([...paired]).toEqual(['Specs/New/Brief.fodt']);
    expect([...judged]).toEqual(['d']);
  });

  it('renames only, in the same folder, and carries LiveDoc’s revision when it moved on', () => {
    const { actions } = plan({
      missing: [{ ...missing('d', 'Plan', 'Plan.fodt'), rev: 5 }],
      candidates: [file('Brief.fodt')],
    });
    expect(actions).toEqual([
      move({
        name: 'Brief',
        path: 'Brief.fodt',
        from: 'Brief.fodt',
        rename: 'Brief',
        rev: { from: 3, to: 5 },
      }),
    ]);
  });

  it('refiles only, keeping the name, and writes a package in the link’s form', () => {
    const { actions } = plan({
      missing: [missing('d', 'Plan', 'Plan.odt', { extension: '.fodt' })],
      candidates: [file('Specs/Plan.odt')],
    });
    expect(actions).toEqual([
      move({
        path: 'Specs/Plan.fodt',
        from: 'Specs/Plan.odt',
        was: 'Plan.odt',
        refile: { placement: { teamId: null, folderId: 'specs' }, create: [] },
      }),
    ]);
  });

  it('moves out of a folder to the covered folder’s top', () => {
    const { actions } = plan({
      missing: [missing('d', 'Plan', 'Specs/Plan.fodt', { folderPath: ['Specs'] })],
      candidates: [file('Plan.fodt')],
      claimed: new Map([[pathKey('Specs/Plan.fodt'), 'Specs/Plan.fodt']]),
    });
    expect(actions).toEqual([
      move({
        was: 'Specs/Plan.fodt',
        refile: { placement: { teamId: null, folderId: 'top' }, create: [] },
      }),
    ]);
  });

  it('is no move, naming the files, when two files hold the bytes or two records share them', () => {
    const twoFiles = plan({ candidates: [file('B.fodt'), file('A.fodt')] });
    expect(twoFiles.actions).toEqual([ambiguous('d', 'Plan.fodt', ['A.fodt', 'B.fodt'], false)]);
    expect(twoFiles.paired.size).toBe(0);
    expect(twoFiles.judged.size).toBe(0);
    const twoRecords = plan({
      missing: [missing('d', 'Plan', 'Plan.fodt'), missing('e', 'Brief', 'Brief.fodt')],
      candidates: [file('A.fodt')],
    });
    expect(twoRecords.actions).toEqual([
      ambiguous('d', 'Plan.fodt', ['A.fodt'], true),
      ambiguous('e', 'Brief.fodt', ['A.fodt'], true),
    ]);
    expect(twoRecords.judged.size).toBe(0);
  });

  it('pairs the one file whose text is alike enough, carrying both hashes', () => {
    const { actions } = plan({
      candidates: [file('Roadmap.fodt', OTHER), file('Notes.fodt', OTHER)],
      alike: new Map([
        [
          'd',
          new Map([
            ['Roadmap.fodt', 0.5],
            ['Notes.fodt', 0.49],
          ]),
        ],
      ]),
    });
    expect(actions).toEqual([
      move({
        name: 'Roadmap',
        path: 'Roadmap.fodt',
        from: 'Roadmap.fodt',
        rename: 'Roadmap',
        hash: OTHER,
      }),
    ]);
  });

  it('is no move when no file is alike enough, or several are', () => {
    const below = plan({
      candidates: [file('Roadmap.fodt', OTHER)],
      alike: new Map([['d', new Map([['Roadmap.fodt', 0.49]])]]),
    });
    expect(below.actions).toEqual([]);
    const several = plan({
      candidates: [file('Roadmap.fodt', OTHER), file('Notes.fodt', OTHER)],
      alike: new Map([
        [
          'd',
          new Map([
            ['Roadmap.fodt', 0.9],
            ['Notes.fodt', 0.6],
          ]),
        ],
      ]),
    });
    expect(several.actions).toEqual([
      ambiguous('d', 'Plan.fodt', ['Notes.fodt', 'Roadmap.fodt'], false),
    ]);
  });

  it('is no move when one file is alike enough to two missing ones; equal bytes pair first', () => {
    const scores = new Map([['Roadmap.fodt', 0.8]]);
    const shared = plan({
      missing: [missing('d', 'Plan', 'Plan.fodt'), missing('e', 'Brief', 'Brief.fodt')],
      candidates: [file('Roadmap.fodt', OTHER)],
      alike: new Map([
        ['d', scores],
        ['e', scores],
      ]),
    });
    expect(shared.actions).toEqual([
      ambiguous('d', 'Plan.fodt', ['Roadmap.fodt'], true),
      ambiguous('e', 'Brief.fodt', ['Roadmap.fodt'], true),
    ]);
    // The file of equal bytes is d's; the other, alike to both, is then e's alone.
    const brief = missing('e', 'Brief', 'Brief.fodt');
    const first = plan({
      missing: [
        missing('d', 'Plan', 'Plan.fodt'),
        { ...brief, record: { ...brief.record, hash: `sha256:${'cc'.repeat(32)}` } },
      ],
      candidates: [file('Plan2.fodt'), file('Roadmap.fodt', OTHER)],
      alike: new Map([
        ['d', scores],
        ['e', scores],
      ]),
      claimed: new Map(),
    });
    expect(first.actions.map((a) => (a.kind === 'native-move' ? a.from : a.kind))).toEqual([
      'Plan2.fodt',
      'Roadmap.fodt',
    ]);
  });

  it('pairs only equal bytes of the same kind, by the extension, never an ignored file', () => {
    const { actions } = plan({
      candidates: [
        file('Changed.fodt', OTHER),
        file('Other.pdf', HASH, null),
        file('None.bin', HASH, null),
        { ...file('Link.fodt'), ignored: 'link' },
      ],
    });
    expect(actions).toEqual([]);
  });

  it('holds a move back whose directory cannot be a folder, naming the directory and its fix', () => {
    const { actions, paired, judged } = plan({ candidates: [file('specs/Plan.fodt')] });
    expect(actions).toEqual([
      {
        kind: 'not-moved',
        documentId: 'd',
        path: 'specs/Plan.fodt',
        was: 'Plan.fodt',
        why: 'folder',
        detail: 'the folder “Specs” differs only in letter case or form; rename one',
      },
    ]);
    expect([...paired]).toEqual(['specs/Plan.fodt']);
    expect([...judged]).toEqual(['d']);
  });

  it('holds a move back whose name is no portable file name', () => {
    const { actions } = plan({ candidates: [file('Plan .fodt')] });
    expect(actions).toEqual([
      {
        kind: 'not-moved',
        documentId: 'd',
        path: 'Plan .fodt',
        was: 'Plan.fodt',
        why: 'name',
        detail: nameProblemText(nameProblemOf('Plan ')!),
      },
    ]);
  });

  it('holds a move back onto a path another document holds, or a file there livedoc did not write', () => {
    const claimed = plan({
      candidates: [file('Brief.fodt')],
      claimed: new Map([
        [pathKey('Plan.fodt'), 'Plan.fodt'],
        [pathKey('brief.fodt'), 'brief.fodt'],
      ]),
    });
    expect(claimed.actions).toEqual([
      expect.objectContaining({ kind: 'not-moved', why: 'collides', detail: 'brief.fodt' }),
    ]);
    const present = plan({
      candidates: [file('Brief.odt')],
      present: new Map([
        [pathKey('Brief.odt'), 'Brief.odt'],
        [pathKey('Brief.fodt'), 'Brief.fodt'],
      ]),
    });
    expect(present.actions).toEqual([
      expect.objectContaining({ kind: 'not-moved', why: 'collides', detail: 'Brief.fodt' }),
    ]);
  });

  it('holds a move into a folder back when the link covers no folder this account can read', () => {
    const { actions } = plan({ candidates: [file('Specs/Plan.fodt')], tree: null });
    expect(actions).toEqual([
      expect.objectContaining({ kind: 'not-moved', why: 'uncovered', detail: null }),
    ]);
    // A rename in place needs no folder.
    const renamed = plan({ candidates: [file('Brief.fodt')], coveredFolderId: null, tree: null });
    expect(renamed.actions).toEqual([
      move({ name: 'Brief', path: 'Brief.fodt', from: 'Brief.fodt', rename: 'Brief' }),
    ]);
  });

  it('keeps LiveDoc’s name when it was renamed there too, moving the file to it', () => {
    const { actions } = plan({
      missing: [missing('d', 'Roadmap', 'Plan.fodt')],
      candidates: [file('Brief.fodt')],
    });
    expect(actions).toEqual([
      move({ name: 'Roadmap', path: 'Roadmap.fodt', from: 'Brief.fodt', kept: true }),
    ]);
  });

  it('is a plain move when both sides moved it to the same path', () => {
    const { actions } = plan({
      missing: [missing('d', 'Brief', 'Plan.fodt')],
      candidates: [file('Brief.fodt')],
    });
    expect(actions).toEqual([move({ name: 'Brief', path: 'Brief.fodt', from: 'Brief.fodt' })]);
  });

  it('refuses to move a file onto LiveDoc’s path where a file livedoc did not write stands', () => {
    const { actions } = plan({
      missing: [missing('d', 'Roadmap', 'Plan.fodt')],
      candidates: [file('Brief.fodt')],
      present: new Map([
        [pathKey('Brief.fodt'), 'Brief.fodt'],
        [pathKey('Roadmap.fodt'), 'Roadmap.fodt'],
      ]),
    });
    expect(actions).toEqual([
      {
        kind: 'refuse',
        documentId: 'd',
        path: 'Brief.fodt',
        reason: 'occupied',
        detail: 'Roadmap.fodt',
        native: true,
      },
    ]);
  });
});
