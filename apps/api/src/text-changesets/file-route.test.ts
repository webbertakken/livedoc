import { beforeEach, describe, expect, it } from 'vitest';
import {
  base64OfBytes,
  LiveThreads,
  readTextDocumentImport,
  TextDocumentState,
  writeTextDocumentFile,
} from '@livedoc/text-documents';
import { parseStoredLevel } from '@livedoc/api-schema';
import { createShareLink } from '../db/share';
import { appendLiveTabUpdate, storedUpdates } from '../live-tabs/live-tab-store';
import { RoomLiveTabs } from '../live-tabs/room-live-tabs';
import { handleDocuments } from '../routes/documents';
import { makeTestRouteContext } from '../routes/test-route-context';
import { TEXT_DOCUMENT_LIVE_TAB } from '../text-documents/text-document-live-tab';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';

// docs/specs/027-repositories/native-files.md "A text document": a file sent back whole, when only the file moved since
// its record, replaces the tab's state as one changeset an Editor sends; a tab that moved past the file's revision is
// stale.

let db: SqliteD1;

function withRoom() {
  const room = new RoomLiveTabs(TEXT_DOCUMENT_LIVE_TAB, {
    env: db.env,
    enqueue: (step) => step(),
    sequence: () => 0,
    sendTo: () => {},
    position: () => ({ epoch: 'e', seq: 0 }),
  });
  (db.env as unknown as { DOCUMENT_ROOM: unknown }).DOCUMENT_ROOM = {
    idFromName: (name: string) => name,
    get: () => ({
      fetch: async (input: string, init?: RequestInit) => {
        const url = new URL(input);
        if (url.pathname === '/broadcast') return new Response(null, { status: 204 });
        const outcome = await room.acceptPosted(
          url.searchParams.get('document')!,
          url.searchParams.get('tab')!,
          new Uint8Array(init!.body as ArrayBuffer),
          {
            level: parseStoredLevel(url.searchParams.get('level')),
            adderKey: url.searchParams.get('adder'),
          },
        );
        return new Response(null, { status: outcome === 'stored' ? 204 : 404 });
      },
    }),
  };
}

async function fileOf(markdown: string, type: 'fodt' | 'docx' = 'fodt'): Promise<string> {
  const read = await readTextDocumentImport(new TextEncoder().encode(markdown), 'md');
  if (!read.ok) throw new Error(read.rejection);
  return base64OfBytes(writeTextDocumentFile(read.document, type).bytes);
}

/** A file of one paragraph with a comment by Bo on all of it. */
async function fileWithComment(text: string, comment: string): Promise<string> {
  const read = await readTextDocumentImport(new TextEncoder().encode(text), 'md');
  if (!read.ok) throw new Error(read.rejection);
  const [paragraph] = read.document.body;
  if (paragraph?.type !== 'paragraph') throw new Error('no paragraph');
  const mark = (edge: 'start' | 'end') => ({ type: 'comment' as const, edge, id: 'x', props: {} });
  const document = {
    ...read.document,
    body: [{ ...paragraph, inlines: [mark('start'), ...paragraph.inlines, mark('end')] }],
    comments: [
      { id: 'x', resolved: false, comments: [{ id: 'x', text: comment, author: { name: 'Bo' } }] },
    ],
  };
  return base64OfBytes(writeTextDocumentFile(document, 'fodt').bytes);
}

const threadsNow = async () =>
  LiveThreads.read(
    TextDocumentState.load(await storedUpdates(db.env, TEXT_DOCUMENT_LIVE_TAB, 't1')),
  ).map((t) => [t.resolved, t.comments.map((c) => c.text)]);

const submit = (body: unknown, opts: { code?: string; query?: string } = {}) =>
  handleDocuments(
    makeTestRouteContext('POST', `/api/documents/D/tabs/t1/changesets${opts.query ?? ''}`, {
      env: db.env,
      owner: opts.code ? 'visitor' : 'owner',
      body: body as Record<string, unknown>,
      ...(opts.code ? { headers: { 'X-Share-Code': opts.code } } : {}),
      token: { id: 'tok-1' },
    }),
  );

const texts = async () =>
  TextDocumentState.paragraphs(
    TextDocumentState.load(await storedUpdates(db.env, TEXT_DOCUMENT_LIVE_TAB, 't1')),
  ).map((p) => p.text);

beforeEach(async () => {
  db = sqliteD1();
  const res = await handleDocuments(
    makeTestRouteContext('POST', '/api/documents', {
      env: db.env,
      owner: 'owner',
      body: {
        id: 'D',
        name: 'Report',
        tabs: [{ id: 't1', kind: 'text-document', name: 'T', format: 'odf', elements: [] }],
      },
    }),
  );
  expect(res.status).toBe(201);
  await appendLiveTabUpdate(
    db.env,
    TEXT_DOCUMENT_LIVE_TAB,
    't1',
    TextDocumentState.fromBody([{ text: 'Hello world' }]),
  );
  await createShareLink(db.env, 'D', 'PARTCODE', 'participate');
  await createShareLink(db.env, 'D', 'VIEWCODE', 'view');
  withRoom();
});

describe('a text document file sent back whole', () => {
  it('replaces the tab’s state as one recorded changeset', async () => {
    const res = await submit({
      file: await fileOf('From the file.\n\nA second.'),
      summary: 'From docs/Plan.fodt',
    });
    expect(res.status).toBe(200);
    const body = await res.json<{
      changeset: { id: string; counts: unknown };
      results: string[];
    }>();
    expect(body.results).toEqual(['replaced ¶1..¶2']);
    expect(body.changeset).toMatchObject({ counts: { added: 2, changed: 0, removed: 0 } });
    expect(await texts()).toEqual(['From the file.', 'A second.']);
    const list = await (
      await handleDocuments(
        makeTestRouteContext('GET', '/api/documents/D/changesets', { env: db.env, owner: 'owner' }),
      )
    ).json<{ changesets: { id: string; summary: string }[] }>();
    expect(list.changesets[0]).toMatchObject({
      id: body.changeset.id,
      summary: 'From docs/Plan.fodt',
    });
  });

  it('keeps a thread the file no longer holds, resolved; removes it only when taken', async () => {
    await submit({ file: await fileWithComment('Hello.', 'Why?') });
    expect(await threadsNow()).toEqual([[false, ['Why?']]]);
    const kept = await submit({ file: await fileOf('Hello, edited.'), path: 'docs/Plan.fodt' });
    expect(await kept.json()).toMatchObject({
      results: ['replaced ¶1', 'resolved 1 comment thread'],
      file: { threadsResolved: 1, threadsRemoved: 0, repliesRemoved: [], conflicts: [] },
    });
    expect(await threadsNow()).toEqual([
      [true, ['Why?', 'Resolved by sync: docs/Plan.fodt no longer holds this comment']],
    ]);
    const taken = await submit({ file: await fileOf('Hello, taken.'), take: true });
    expect(await taken.json()).toMatchObject({
      results: ['replaced ¶1', 'removed 1 comment thread'],
      file: { threadsResolved: 0, threadsRemoved: 1 },
    });
    expect(await threadsNow()).toEqual([]);
  });

  it('is revertable as any changeset', async () => {
    const sent = await (
      await submit({ file: await fileOf('Replaced.') })
    ).json<{ changeset: { id: string } }>();
    const revert = await handleDocuments(
      makeTestRouteContext('POST', `/api/documents/D/changesets/${sent.changeset.id}/revert`, {
        env: db.env,
        owner: 'owner',
      }),
    );
    expect(revert.status).toBe(200);
    expect(await texts()).toEqual(['Hello world']);
  });

  it('answers a dry run, and nothing for a file the same as the state', async () => {
    const dry = await submit({ file: await fileOf('Dry.') }, { query: '?dryRun=1' });
    expect(await dry.json()).toMatchObject({ dryRun: true, changeset: null });
    expect(await texts()).toEqual(['Hello world']);
    await submit({ file: await fileOf('Same.') });
    const again = await submit({ file: await fileOf('Same.') });
    expect(await again.json()).toMatchObject({ changeset: null });
  });

  it('is stale when the tab moved past the file’s revision', async () => {
    const res = await submit({ file: await fileOf('Late.'), baseRev: 999 });
    expect(res.status).toBe(412);
    expect(await res.json()).toMatchObject({ error: 'stale_tab' });
    expect(await texts()).toEqual(['Hello world']);
  });

  it('is an Editor’s alone: a Participant is refused, a Viewer is denied', async () => {
    const participant = await submit({ file: await fileOf('No.') }, { code: 'PARTCODE' });
    expect(participant.status).toBe(403);
    expect(await participant.json()).toMatchObject({ error: 'forbidden_operation' });
    const viewer = await submit({ file: await fileOf('No.') }, { code: 'VIEWCODE' });
    expect(viewer.status).toBe(403);
    expect(await texts()).toEqual(['Hello world']);
  });

  it('refuses a file of the other format and one that does not read', async () => {
    const docx = await submit({ file: await fileOf('Word.', 'docx') });
    expect(docx.status).toBe(415);
    expect(await docx.json()).toMatchObject({ error: 'package_wrong_type' });
    const junk = await submit({ file: base64OfBytes(new TextEncoder().encode('not a document')) });
    expect(junk.status).toBeGreaterThanOrEqual(400);
    expect(junk.status).toBeLessThan(500);
  });

  it('refuses a malformed body by name', async () => {
    for (const body of [
      { file: '', summary: 'x' },
      { file: await fileOf('A.'), ops: 'append "x"' },
      { file: await fileOf('A.'), baseRev: 0 },
      { file: await fileOf('A.'), summary: 3 },
      { file: await fileOf('A.'), take: 'yes' },
      { file: await fileOf('A.'), path: '' },
      { file: await fileOf('A.'), base: await fileOf('B.') },
    ]) {
      const res = await submit(body);
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ error: 'invalid_body' });
    }
    const long = await submit({ file: await fileOf('A.'), summary: 'x'.repeat(10_000) });
    expect(await long.json()).toMatchObject({ error: 'invalid_value' });
  });
});

// native-files.md "A text document", both moved: the file's text merged into the tab as it stands.
describe('a text document file merged by its text', () => {
  type Merged = {
    changeset: { id: string } | null;
    results: string[];
    merge: {
      conflicts: { paragraph: number; kind: string }[];
      unapplied: unknown[];
      baseless: boolean;
    };
  };
  const merge = async (
    body: Record<string, unknown>,
    opts: { code?: string; query?: string } = {},
  ) =>
    submit({ merge: true, path: 'docs/Plan.fodt', summary: 'From docs/Plan.fodt', ...body }, opts);

  it('takes what only the file changed, as one recorded changeset', async () => {
    const res = await merge({
      base: await fileOf('Hello world'),
      file: await fileOf('Hello world\n\nAdded in the file.'),
    });
    expect(res.status).toBe(200);
    const body = await res.json<Merged>();
    expect(body.merge).toEqual({
      conflicts: [],
      unapplied: [],
      baseless: false,
      threadsResolved: 0,
      repliesRemoved: [],
    });
    expect(body.results).toEqual(['merged ¶2']);
    expect(body.changeset).not.toBeNull();
    expect(await texts()).toEqual(['Hello world', 'Added in the file.']);
  });

  it('keeps LiveDoc’s text where both changed it, noting the file’s', async () => {
    const body = await (
      await merge({ base: await fileOf('Hello there'), file: await fileOf('Hello file') })
    ).json<Merged>();
    expect(body.merge.conflicts).toEqual([{ paragraph: 1, kind: 'text' }]);
    expect(body.results[0]).toMatch(/^noted ¶1 /);
    expect(await texts()).toEqual(['Hello world']);
  });

  it('is baseless without a base, or with one that does not read', async () => {
    const none = await (await merge({ file: await fileOf('Hello file') })).json<Merged>();
    expect(none.merge).toMatchObject({
      baseless: true,
      conflicts: [{ paragraph: 1, kind: 'text' }],
    });
    const junk = await (
      await merge({
        base: base64OfBytes(new TextEncoder().encode('not a document')),
        file: await fileOf('Hello world, again'),
      })
    ).json<Merged>();
    expect(junk.merge.baseless).toBe(true);
    expect(await texts()).toEqual(['Hello world']);
  });

  it('answers a dry run without writing, and nothing when the text is already there', async () => {
    const dry = await merge(
      { base: await fileOf('Hello world'), file: await fileOf('Hello world, dry') },
      { query: '?dryRun=1' },
    );
    expect(await dry.json()).toMatchObject({
      dryRun: true,
      changeset: null,
      results: ['merged ¶1'],
    });
    const same = await merge({
      base: await fileOf('Hello world'),
      file: await fileOf('Hello world'),
    });
    expect(await same.json()).toMatchObject({ changeset: null, results: ['nothing to merge'] });
    expect(await texts()).toEqual(['Hello world']);
  });

  it('is an Editor’s alone, and refuses a file that does not read', async () => {
    const participant = await merge({ file: await fileOf('No.') }, { code: 'PARTCODE' });
    expect(participant.status).toBe(403);
    const docx = await merge({ file: await fileOf('Word.', 'docx') });
    expect(docx.status).toBe(415);
  });

  it('refuses a malformed merge by name', async () => {
    const file = await fileOf('A.');
    for (const body of [
      { file, merge: 'yes' },
      { file, baseRev: 3 },
      { file, base: '' },
      { file, path: '' },
      { file, path: 'a\nb' },
      { file, path: 'x'.repeat(2000) },
      { file, take: true },
      { file, base: file, merge: undefined },
      { file, ops: 'append "x"' },
      { file, summary: 3 },
    ]) {
      const res = await merge(body);
      expect(res.status, JSON.stringify(Object.keys(body))).toBe(400);
    }
  });
});
