// docs/specs/035-pdf-documents/agents.md "How a changeset is written": sent on the PDF tab, text found in the file as a
// view reads it, applied to the live changes as they stand, stored and judged by the room as the token owner's,
// recorded beside the document's other changesets, toasted, and reverted exactly once; each refusal named, writing
// nothing.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseStoredLevel } from '@livedoc/api-schema';
import type { BlobKey } from '@livedoc/document';
import { PdfLiveChanges, PdfThreads } from '@livedoc/pdf-documents';
import { signedPdf, textPdf } from '@livedoc/pdf-documents/testing';
import { testFilesBucket } from '../blob-store/test-files-bucket';
import { createShareLink } from '../db/share';
import { appendLiveTabUpdate, storedUpdates } from '../live-tabs/live-tab-store';
import { RoomLiveTabs } from '../live-tabs/room-live-tabs';
import { makePdfDocument, storeBlob } from '../pdf-documents/pdf-room-test-kit';
import { PDF_LIVE_TAB } from '../pdf-documents/pdf-live-tab';
import { handleDocuments } from '../routes/documents';
import { makeTestRouteContext } from '../routes/test-route-context';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import { pdfCountsOf } from './routes';

let db: SqliteD1;
let key: BlobKey;
let notices: unknown[];

// A room whose internal door runs the real room side over the test's database, its Participant judge included.
function withRoom() {
  notices = [];
  const room = new RoomLiveTabs(PDF_LIVE_TAB, {
    env: db.env,
    enqueue: (step) => step(),
    sequence: () => 0,
    sendTo: () => {},
    position: () => ({ epoch: 'e' }),
  });
  (db.env as unknown as { DOCUMENT_ROOM: unknown }).DOCUMENT_ROOM = {
    idFromName: (name: string) => name,
    get: () => ({
      fetch: async (input: string, init?: RequestInit) => {
        const url = new URL(input);
        if (url.pathname === '/broadcast') {
          notices.push((JSON.parse(init!.body as string) as { op: unknown }).op);
          return new Response(null, { status: 204 });
        }
        if (url.pathname !== '/live-tab-update') return new Response(null, { status: 404 });
        const outcome = await room.acceptPosted(
          url.searchParams.get('document')!,
          url.searchParams.get('tab')!,
          new Uint8Array(init!.body as ArrayBuffer),
          {
            level: parseStoredLevel(url.searchParams.get('level')),
            adderKey: url.searchParams.get('adder'),
            ...(url.searchParams.get('on') ? { on: url.searchParams.get('on')! } : {}),
          },
        );
        if (outcome === 'level' || outcome === 'not-yours')
          return Response.json(outcome === 'not-yours' ? { name: 'not_your_mark' } : {}, {
            status: 403,
          });
        if (outcome === 'stands-elsewhere') return new Response(null, { status: 412 });
        return new Response(null, { status: outcome === 'stored' ? 204 : 404 });
      },
    }),
  };
}

function call(
  method: 'GET' | 'POST',
  path: string,
  opts: { body?: unknown; code?: string; token?: boolean } = {},
) {
  return handleDocuments(
    makeTestRouteContext(method, path, {
      env: db.env,
      owner: opts.code ? 'visitor' : 'ada',
      ...(opts.body !== undefined ? { body: opts.body as Record<string, unknown> } : {}),
      ...(opts.code ? { headers: { 'X-Share-Code': opts.code } } : {}),
      ...(opts.token ? { token: { id: 'tok-1' } } : {}),
    }),
  );
}

const submit = (body: unknown, opts: { code?: string; query?: string } = {}) =>
  call('POST', `/api/documents/D/tabs/t1/changesets${opts.query ?? ''}`, {
    body,
    token: true,
    ...(opts.code ? { code: opts.code } : {}),
  });

const live = async () => PdfLiveChanges.load(await storedUpdates(db.env, PDF_LIVE_TAB, 't1'));

type Answer = {
  changeset: { id: string; counts: { added: number; changed: number } } | null;
  results: string[];
  text: string;
  dryRun: boolean;
};

beforeEach(async () => {
  db = sqliteD1();
  db.env.FILES = testFilesBucket();
  const bytes = await textPdf(2);
  key = await storeBlob(db.env, bytes);
  expect(await makePdfDocument(db.env, key, bytes.byteLength)).toBe(201);
  await createShareLink(db.env, 'D', 'VIEWCODE', 'view');
  await createShareLink(db.env, 'D', 'PARTCODE', 'participate');
  withRoom();
  vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('submitting a PDF changeset', () => {
  it('applies, stores, records and toasts the operations', async () => {
    const res = await submit({
      ops: 'highlight "Page 2"\ncomment "Page 1" "Check this"',
      summary: 'review',
    });
    expect(res.status).toBe(200);
    const body = await res.json<Answer>();
    expect(body.results).toEqual([
      expect.stringMatching(/^highlighted \S+ page 2 "Page 2"$/),
      expect.stringMatching(/^commented \S+ page 1$/),
    ]);
    expect(body.changeset?.id).toMatch(/^pc_/);
    expect(body.changeset?.counts).toEqual({ added: 2, changed: 0, removed: 0 });
    const doc = await live();
    expect(PdfLiveChanges.marks(doc)).toHaveLength(2);
    expect(PdfLiveChanges.stored(doc)?.blob).toBe(key);
    expect(PdfThreads.read(doc)[0]?.comments[0]?.text).toBe('Check this');
    expect(notices).toEqual([
      expect.objectContaining({
        kind: 'pdf-changeset',
        tabId: 't1',
        id: body.changeset!.id,
        summary: 'review',
        agentKey: expect.any(String),
      }),
    ]);
    expect(console.info).toHaveBeenCalledWith(
      expect.stringMatching(/^\[pdf\] changeset applied operations=2 /),
    );
    const list = await (
      await call('GET', '/api/documents/D/changesets')
    ).json<{
      changesets: { id: string }[];
    }>();
    expect(list.changesets.map((c) => c.id)).toContain(body.changeset!.id);
    const one = await call('GET', `/api/documents/D/changesets/${body.changeset!.id}`);
    expect((await one.json<{ results: string[] }>()).results).toEqual(body.results);
  });

  it('answers a dry run’s results and writes nothing', async () => {
    const res = await submit({ ops: 'highlight "Page 2"' }, { query: '?dryRun=1' });
    const body = await res.json<Answer>();
    expect(body).toMatchObject({ dryRun: true, changeset: null });
    expect(body.results).toHaveLength(1);
    expect(PdfLiveChanges.marks(await live())).toEqual([]);
  });

  it('refuses text that is not there, by name and line, writing nothing', async () => {
    const res = await submit({ ops: 'highlight "Page 2"\nhighlight "Nowhere at all"' });
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ error: 'text_not_found', line: 2, operation: 2 });
    expect(PdfLiveChanges.marks(await live())).toEqual([]);
    expect(console.warn).toHaveBeenCalledWith(
      expect.stringMatching(/^\[pdf\] changeset refused name=text_not_found /),
    );
  });

  it('names every occurrence of an ambiguous text', async () => {
    const res = await submit({ ops: 'highlight "quick brown fox"' });
    expect(res.status).toBe(422);
    const body = await res.json<{ error: string; occurrences: { page: number }[] }>();
    expect(body.error).toBe('text_ambiguous');
    expect(body.occurrences.map((o) => o.page)).toEqual([1, 2]);
  });

  it('refuses a line it cannot read, and a body without operations', async () => {
    const bad = await submit({ ops: 'sign here' });
    expect(bad.status).toBe(400);
    expect(await bad.json()).toMatchObject({ error: 'invalid_operation', line: 1 });
    const none = await submit({ summary: 'x' });
    expect(none.status).toBe(400);
    expect(await none.json()).toMatchObject({ error: 'invalid_body' });
    const long = await submit({ ops: 'highlight "Page 2"', summary: 'x'.repeat(1000) });
    expect(await long.json()).toMatchObject({ error: 'invalid_value' });
  });

  it('lets a Participant review as themselves, and refuses removing another’s mark', async () => {
    const made = await (await submit({ ops: 'highlight "Page 2"' })).json<Answer>();
    const ref = /^highlighted (\S+)/.exec(made.results[0]!)![1]!;
    const own = await submit({ ops: 'note page 1 72 72 "Mine"' }, { code: 'PARTCODE' });
    expect(own.status).toBe(200);
    const theirs = await submit({ ops: `remove ${ref}` }, { code: 'PARTCODE' });
    expect(theirs.status).toBe(403);
    expect(await theirs.json()).toMatchObject({ error: 'level_too_low', line: 1 });
  });

  it('runs an Editor’s Editing operations, and refuses them to a Participant', async () => {
    const res = await submit({ ops: 'pages rotate 2 90\nproperties title "Lease"' });
    expect(res.status).toBe(200);
    const body = await res.json<Answer>();
    expect(body.results).toEqual(['rotated 2', 'set title']);
    expect(body.changeset?.counts).toEqual({ added: 0, changed: 2, removed: 0 });
    expect(PdfLiveChanges.properties(await live()).standard.title).toBe('Lease');
    const participant = await submit({ ops: 'pages delete 1' }, { code: 'PARTCODE' });
    expect(participant.status).toBe(403);
    expect(await participant.json()).toMatchObject({ error: 'level_too_low', line: 1 });
  });

  // agents.md "How a changeset is written": replace-text reads the pages' own text boxes, only when it is asked.
  it('replaces a page’s own text, its boxes read for it', async () => {
    const res = await submit({ ops: 'replace-text "Page 2" "Page Two"' });
    expect(res.status).toBe(200);
    expect((await res.json<Answer>()).results).toEqual(['replaced page 2 "Page 2"']);
    const edits = PdfLiveChanges.textBoxEdits(await live()).map(({ edit }) =>
      edit.kind === 'text' ? edit.runs.map((run) => run.text).join('') : '',
    );
    expect(edits).toEqual(['Page Two']);
  });

  it('refuses an Editing operation on a signed file unless the changeset allows it', async () => {
    const signed = await signedPdf();
    const blob = await storeBlob(db.env, signed);
    expect(await makePdfDocument(db.env, blob, signed.byteLength, 'E')).toBe(201);
    const send = (ops: string) =>
      call('POST', '/api/documents/E/tabs/E-t1/changesets', { body: { ops }, token: true });
    const refused = await send('pages rotate 1 90');
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ error: 'would_invalidate_signatures', line: 1 });
    const allowed = await send('allow-invalidating-signatures\npages rotate 1 90');
    expect(allowed.status).toBe(200);
  });

  it('refuses a Viewer', async () => {
    expect((await submit({ ops: 'highlight "Page 2"' }, { code: 'VIEWCODE' })).status).toBe(403);
  });

  it('refuses live changes that stand on another stored file', async () => {
    const other = PdfLiveChanges.load();
    PdfLiveChanges.setStored(other, { blob: 'f'.repeat(64) as BlobKey, pages: 2 });
    await appendLiveTabUpdate(db.env, PDF_LIVE_TAB, 't1', PdfLiveChanges.encode(other));
    const res = await submit({ ops: 'highlight "Page 2"' });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: 'stored_file_changed' });
  });

  it('answers 503 when the room is out of reach', async () => {
    (db.env as unknown as { DOCUMENT_ROOM: unknown }).DOCUMENT_ROOM = {
      idFromName: (name: string) => name,
      get: () => ({ fetch: async () => new Response(null, { status: 500 }) }),
    };
    const res = await submit({ ops: 'highlight "Page 2"' });
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ error: 'room_unavailable' });
  });
});

describe('reverting a PDF changeset', () => {
  it('undoes exactly its step, resolves its threads, and writes nothing twice', async () => {
    const first = await (
      await submit({ ops: 'highlight "Page 2"\ncomment "Page 1" "Why?"' })
    ).json<Answer>();
    const later = await (await submit({ ops: 'note page 2 72 72 "Kept"' })).json<Answer>();
    expect(later.changeset).not.toBeNull();
    const revert = await call('POST', `/api/documents/D/changesets/${first.changeset!.id}/revert`, {
      token: true,
    });
    expect(revert.status).toBe(200);
    const body = await revert.json<{ changeset: { id: string } | null }>();
    expect(body.changeset?.id).toMatch(/^pc_/);
    const doc = await live();
    expect(PdfLiveChanges.marks(doc).map((mark) => mark.kind)).toEqual(['note']);
    expect(PdfThreads.read(doc).filter((thread) => !thread.resolved)).toHaveLength(1);
    expect(notices.at(-1)).toMatchObject({ kind: 'pdf-changeset', revertOf: first.changeset!.id });
    const again = await call('POST', `/api/documents/D/changesets/${first.changeset!.id}/revert`);
    expect(await again.json()).toEqual({ changeset: null });
  });

  it('refuses a Participant’s revert', async () => {
    const first = await (await submit({ ops: 'highlight "Page 2"' })).json<Answer>();
    const res = await call('POST', `/api/documents/D/changesets/${first.changeset!.id}/revert`, {
      code: 'PARTCODE',
    });
    expect(res.status).toBe(403);
  });
});

describe('pdfCountsOf', () => {
  it('counts marks made as added, and every other change as changed', () => {
    expect(
      pdfCountsOf([
        'highlighted m1 page 1 "a"',
        'struck through m2 page 1 "b"',
        'noted m3 page 2',
        'replied m1',
        'already resolved m1',
        'filled "name"',
      ]),
    ).toEqual({ added: 3, changed: 2, removed: 0 });
  });
});
