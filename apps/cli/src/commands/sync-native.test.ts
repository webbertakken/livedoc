import { describe, expect, it } from 'vitest';
import { run } from '../main';
import { EXIT } from '../output/exit-codes';
import { SyncRecord } from '../link/sync-record';
import { fakeIo, TOKEN, type FakeIo } from '../testing/fake-io';
import {
  box,
  hostDoc,
  linkHost,
  spreadsheetDoc,
  textDoc,
  type HostDoc,
} from '../testing/link-host';

// `sync` writing native files (docs/specs/027-repositories/native-files.md "What a link writes", "The sync record",
// "Sync states"; agents-and-sync.md "Repository sync"): a text document as its `.fodt`, `.odt` or `.docx`, its
// record beside it, rewritten as it moves on, never over a change made here.

const folders = [{ id: 'games', name: 'Minigames', parentId: null, teamId: null }];
const toml = (level: string, extra = '') =>
  `[covers]\nfolder = "games"\n[mirror]\nlevel = "${level}"\ndir = "docs"\n${extra}`;

function setup(docs: HostDoc[], files: Record<string, string> = {}, extra = '') {
  const host = linkHost(docs, folders);
  // Runs before each request the host answers: a person saving files while the pass reads LiveDoc.
  const hooks: { before: (url: URL) => Promise<void> } = { before: async () => {} };
  const io = fakeIo({
    env: { LIVEDOC_TOKEN: TOKEN },
    routes: [
      async (request, url) => {
        await hooks.before(url);
        return host.route(request, url);
      },
    ],
    files: { '/work/livedoc.toml': toml('files', extra), ...files },
  });
  return { host, io, hooks };
}

async function sync(io: FakeIo, ...args: string[]) {
  const [outBefore, errBefore] = [io.out().length, io.err().length];
  const code = await run(['sync', ...args], io);
  return {
    code,
    out: io.out().slice(outBefore).split('\n').filter(Boolean),
    err: io.err().slice(errBefore),
  };
}

const plan = () => textDoc('d-plan', 'Launch plan', { folderId: 'games' });
const word = () => textDoc('d-word', 'Brief', { folderId: 'games' }, 'ooxml');
const file = (io: FakeIo, path: string) => io.fileMap.get(path)?.data;
const FODT = '/work/docs/Launch plan.fodt';
const RECORD = '/work/.livedoc/main/d-plan.json';
const recordOf = (io: FakeIo, path = RECORD) =>
  JSON.parse(file(io, path) ?? 'null') as SyncRecord | null;

describe('sync writing native files', () => {
  it('writes a text document as its .fodt and a Word one as its .docx, each with its record', async () => {
    const { io } = setup([plan(), word()]);
    const first = await sync(io);
    expect(first.code).toBe(0);
    expect(first.out).toEqual([
      '+ docs/Brief.docx  "Brief" · rev 1',
      '+ docs/Launch plan.fodt  "Launch plan" · rev 1',
      '~ docs/INDEX.md',
      '2 written',
    ]);
    expect(file(io, FODT)).toBe('fodt of Launch plan: Launch plan words');
    expect(file(io, '/work/docs/Brief.docx')).toBe('docx of Brief: Brief words');
    expect(recordOf(io)).toEqual({
      path: 'Launch plan.fodt',
      document: 'd-plan',
      tab: 'd-plan-w',
      rev: 1,
      hash: await SyncRecord.hashOf(new TextEncoder().encode(file(io, FODT))),
    });
    expect(file(io, RECORD)!.endsWith('}\n')).toBe(true);
    expect(file(io, '/work/docs/INDEX.md')).toContain('- Files: `Launch plan.fodt`');
    // No mirror file for a native document.
    expect([...io.fileMap.keys()].some((p) => p.endsWith('.livedoc.json'))).toBe(false);
    expect(await sync(io)).toMatchObject({ code: 0, out: ['2 in step'] });
  });

  it('writes .odt under form = "package"', async () => {
    const { io } = setup([plan()], {}, '[text-documents]\nform = "package"\n');
    await sync(io);
    expect(file(io, '/work/docs/Launch plan.odt')).toBe('odt of Launch plan: Launch plan words');
    expect(recordOf(io)?.path).toBe('Launch plan.odt');
  });

  it('rewrites the file as LiveDoc moves on, and moves it with a rename or a form change', async () => {
    const { host, io } = setup([plan()]);
    await sync(io);
    host.write('d-plan', 'New words');
    expect((await sync(io)).out).toEqual([
      '~ docs/Launch plan.fodt  "Launch plan" · rev 1→2',
      '~ docs/INDEX.md',
      '1 written',
    ]);
    expect(file(io, FODT)).toBe('fodt of Launch plan: New words');
    expect(recordOf(io)?.rev).toBe(2);

    host.doc('d-plan').name = 'Go-live plan';
    expect((await sync(io)).out[0]).toBe(
      '~ docs/Go-live plan.fodt  "Go-live plan" · from docs/Launch plan.fodt',
    );
    expect(file(io, FODT)).toBeUndefined();
    expect(file(io, '/work/docs/Go-live plan.fodt')).toBe('fodt of Go-live plan: New words');
    expect(recordOf(io)?.path).toBe('Go-live plan.fodt');

    await io.files.write(
      '/work/livedoc.toml',
      toml('files', '[text-documents]\nform = "package"\n'),
    );
    expect((await sync(io)).out[0]).toBe(
      '~ docs/Go-live plan.odt  "Go-live plan" · from docs/Go-live plan.fodt',
    );
    expect(file(io, '/work/docs/Go-live plan.fodt')).toBeUndefined();
  });

  it('moves a file whose name changed only in letter case through a rename of the file', async () => {
    const { host, io } = setup([plan()]);
    await sync(io);
    host.doc('d-plan').name = 'Launch Plan';
    await sync(io);
    expect(file(io, FODT)).toBeUndefined();
    expect(file(io, '/work/docs/Launch Plan.fodt')).toBe('fodt of Launch Plan: Launch plan words');
  });

  it('says the comment threads a file sent whole no longer holds are resolved, not deleted', async () => {
    const { host, io } = setup([plan()]);
    await sync(io);
    await io.files.write(FODT, 'comments stripped');
    host.sendThreads = {
      threadsResolved: 1,
      threadsRemoved: 0,
      repliesRemoved: [{ author: 'Bo', words: 'Old reply.' }],
      conflicts: [{ paragraph: 2, kind: 'comment' }],
    };
    expect((await sync(io)).out.slice(0, 4)).toEqual([
      '~ docs/Launch plan.fodt  "Launch plan" · from the file · rev 1→2',
      "? docs/Launch plan.fodt: ¶2 changed here and in LiveDoc; LiveDoc's comment kept, the file's noted on it",
      '? docs/Launch plan.fodt: 1 comment thread the file removed is resolved in LiveDoc, not deleted',
      '? docs/Launch plan.fodt: removed a reply by Bo, as the file did: "Old reply."',
    ]);
  });

  it('sends a file changed here whole, and merges one changed on both sides', async () => {
    const { host, io } = setup([plan(), word()]);
    await sync(io);
    await io.files.write(FODT, 'edited here');
    const sent = await sync(io);
    expect(sent.out).toEqual([
      '~ docs/Launch plan.fodt  "Launch plan" · from the file · rev 1→2',
      '~ docs/INDEX.md',
      '1 in step · 1 written',
    ]);
    expect(sent.code).toBe(EXIT.done);
    expect(host.sent).toEqual([
      {
        documentId: 'd-plan',
        baseRev: 1,
        summary: 'From docs/Launch plan.fodt',
        path: 'docs/Launch plan.fodt',
      },
    ]);
    expect(file(io, FODT)).toBe('fodt of Launch plan: from file: edited here');
    expect(recordOf(io)?.rev).toBe(2);
    expect((await sync(io)).out).toEqual(['2 in step']);

    await io.files.write(FODT, 'edited again');
    host.write('d-plan', 'Moved on');
    host.write('d-word', 'Moved on too');
    const both = await sync(io);
    expect(both.code).toBe(EXIT.done);
    expect(both.out).toContain(
      '~ docs/Launch plan.fodt  "Launch plan" · merged from the file · rev 2→4',
    );
    // Merged from the bytes the send last wrote, kept as its base.
    expect(host.merges).toEqual([
      {
        documentId: 'd-plan',
        base: 'fodt of Launch plan: from file: edited here',
        path: 'docs/Launch plan.fodt',
        summary: 'From docs/Launch plan.fodt',
      },
    ]);
    expect(file(io, FODT)).toBe('fodt of Launch plan: merged: edited again');
    expect(recordOf(io)?.rev).toBe(4);
    expect(file(io, '/work/docs/Brief.docx')).toBe('docx of Brief: Moved on too');
  });

  it('rebuilds a missing record from a file that matches, and merges one that does not without a base', async () => {
    const { host, io } = setup([plan(), word()]);
    await sync(io);
    await io.files.remove(RECORD);
    await io.files.remove('/work/.livedoc/main/d-word.json');
    await io.files.write('/work/docs/Brief.docx', 'not what LiveDoc holds');
    const out = await sync(io);
    expect(out.out).toEqual([
      '~ docs/Brief.docx  "Brief" · merged from the file · rev 1→2',
      '~ docs/INDEX.md',
      '1 in step · 1 written',
    ]);
    expect(host.merges).toEqual([expect.objectContaining({ documentId: 'd-word', base: null })]);
    expect(recordOf(io)?.path).toBe('Launch plan.fodt');
    expect(file(io, '/work/.livedoc/main/d-word.json')).toContain('"rev":2');
  });

  it('rebuilds a record that is no record, never trusting it', async () => {
    const { io } = setup([plan()]);
    await sync(io);
    await io.files.write(RECORD, '{"path":"../../etc/passwd"}');
    expect((await sync(io)).out).toEqual(['1 in step']);
    expect(recordOf(io)?.path).toBe('Launch plan.fodt');
  });

  it('deletes nothing when its only file is gone, and writes it again once its record goes', async () => {
    const { io } = setup([plan()]);
    await sync(io);
    await io.files.remove(FODT);
    expect((await sync(io)).out).toEqual([
      '! docs is missing its files: nothing was deleted. Put them back, or delete the documents in LiveDoc',
    ]);
    expect(file(io, FODT)).toBeUndefined();
    await io.files.remove(RECORD);
    await sync(io);
    expect(file(io, FODT)).toBe('fodt of Launch plan: Launch plan words');
  });

  it('removes the file and record of a trashed document, and keeps one changed here', async () => {
    const { host, io } = setup([plan(), word()]);
    await sync(io);
    await io.files.write('/work/docs/Brief.docx', 'edited');
    host.doc('d-plan').state = 'trashed';
    host.doc('d-word').state = 'trashed';
    const out = await sync(io);
    expect(out.out).toEqual([
      '! docs/Brief.docx: gone from the link, but changed here; kept. Delete it to let it go',
      '- docs/Launch plan.fodt  "Launch plan" · in the Trash',
      '~ docs/INDEX.md',
      '1 removed · 1 refused',
    ]);
    expect(file(io, FODT)).toBeUndefined();
    expect(file(io, RECORD)).toBeUndefined();
    expect(file(io, '/work/docs/Brief.docx')).toBe('edited');
  });

  it('holds back a document whose name is no file name, and two whose paths collide', async () => {
    const { io } = setup([
      textDoc('d-bad', 'Q3: plan', { folderId: 'games' }),
      textDoc('d-a', 'Notes', { folderId: 'games' }),
      textDoc('d-b', 'notes', { folderId: 'games' }),
    ]);
    const out = await sync(io);
    expect(out.code).toBe(EXIT.rejected);
    expect(out.out).toEqual([
      '+ docs/Notes.fodt  "Notes" · rev 1',
      '! "Q3: plan": not synced, it can’t be a file name: remove :',
      '! "notes": not synced, docs/Notes.fodt already holds a document of that name; rename one',
      '~ docs/INDEX.md',
      '1 written · 2 refused',
    ]);
  });

  it('replaces a document’s mirror file with its native file once that is written', async () => {
    // Mirrored while its tab was a diagram; a text document now.
    const doc = plan();
    const tab = doc.tabs[0]!;
    delete tab.kind;
    const { io } = setup([doc]);
    await sync(io);
    const MIRROR = '/work/docs/launch-plan.livedoc.json';
    expect(file(io, MIRROR)).toBeDefined();
    tab.kind = 'text-document';
    tab.rev += 1;
    const out = await sync(io);
    expect(out.out).toEqual([
      '- docs/launch-plan.livedoc.json  "Launch plan" · now written as its native file',
      '+ docs/Launch plan.fodt  "Launch plan" · rev 2',
      '~ docs/INDEX.md',
      '1 written · 1 removed',
    ]);
    expect(file(io, MIRROR)).toBeUndefined();
    expect(file(io, '/work/docs/launch-plan.md')).toBeUndefined();
    expect(file(io, FODT)).toBeDefined();
  });

  it('removes native files and their records when the level is lowered, keeping a changed one', async () => {
    const { io } = setup([plan(), word()]);
    await sync(io);
    await io.files.write('/work/docs/Brief.docx', 'edited');
    await io.files.write('/work/livedoc.toml', toml('index'));
    const out = await sync(io);
    expect(out.out).toContain(
      '- docs/Launch plan.fodt  "Launch plan.fodt" · level index keeps no native files',
    );
    expect(out.out).toContain(
      '! docs/Brief.docx: level index keeps no native files, but this one changed here; kept. Delete it to let it go',
    );
    expect(file(io, FODT)).toBeUndefined();
    expect(file(io, RECORD)).toBeUndefined();
  });

  it('writes nothing on a dry run, and names what it would write in INDEX.md’s place', async () => {
    const { io } = setup([plan()]);
    const out = await sync(io, '--dry-run');
    expect(out.out).toEqual([
      '+ docs/Launch plan.fodt  "Launch plan" · rev 1',
      '~ docs/INDEX.md',
      '1 written',
      'dry run: nothing written',
    ]);
    expect(file(io, FODT)).toBeUndefined();
    expect(file(io, RECORD)).toBeUndefined();
  });

  it('keeps a diagram as its mirror file beside native files', async () => {
    const { io } = setup([plan(), hostDoc('d-menu', 'Menu', { folderId: 'games' })]);
    await sync(io);
    expect(file(io, '/work/docs/menu.livedoc.json')).toBeDefined();
    expect(file(io, FODT)).toBeDefined();
  });
});

describe('sync writing native files, at the edges', () => {
  it('records a new revision whose bytes are the same without rewriting the file', async () => {
    const { host, io } = setup([plan()]);
    await sync(io);
    const before = io.fileMap.get(FODT);
    host.edit('d-plan');
    expect((await sync(io)).out[0]).toBe('~ docs/Launch plan.fodt  "Launch plan" · rev 1→2');
    expect(io.fileMap.get(FODT)).toBe(before);
    expect(recordOf(io)?.rev).toBe(2);
  });

  it('never moves a file onto one it did not write', async () => {
    const { host, io } = setup([plan()]);
    await sync(io);
    await io.files.write('/work/docs/Roadmap.fodt', 'a person wrote this');
    host.doc('d-plan').name = 'Roadmap';
    expect((await sync(io)).out[0]).toBe(
      '! docs/Launch plan.fodt: not moved, docs/Roadmap.fodt is already there and livedoc did not write it; kept. Move or rename that file, then livedoc sync',
    );
    expect(file(io, '/work/docs/Roadmap.fodt')).toBe('a person wrote this');
  });

  it('keeps a mirror file while the tab will not answer its format, and writes nothing', async () => {
    const doc = plan();
    const tab = doc.tabs[0]!;
    delete tab.kind;
    const { io } = setup([doc]);
    await sync(io);
    tab.kind = 'text-document';
    tab.failTab = 503;
    const out = await sync(io);
    expect(out.code).toBe(EXIT.failure);
    expect(out.out[0]).toMatch(/^! "Launch plan": .*; files kept$/);
    expect(file(io, '/work/docs/launch-plan.livedoc.json')).toBeDefined();
    expect(file(io, FODT)).toBeUndefined();
  });

  it('keeps the file and its record when its bytes cannot be read, and stops at a refused credential', async () => {
    const { host, io } = setup([plan()]);
    await sync(io);
    host.write('d-plan', 'Later');
    host.doc('d-plan').tabs[0]!.failFile = 503;
    const out = await sync(io);
    expect(out.code).toBe(EXIT.failure);
    expect(file(io, FODT)).toBe('fodt of Launch plan: Launch plan words');
    expect(recordOf(io)?.rev).toBe(1);
    host.doc('d-plan').tabs[0]!.failFile = 401;
    expect((await sync(io)).code).toBe(EXIT.auth);
    // A record-less file is read to rebuild its record: a failed read keeps it, and writes no record.
    host.doc('d-plan').tabs[0]!.failFile = 503;
    await io.files.remove(RECORD);
    expect((await sync(io)).code).toBe(EXIT.failure);
    expect(file(io, RECORD)).toBeUndefined();
  });

  it('never writes over or removes a file edited while the pass ran', async () => {
    const { host, io, hooks } = setup([plan(), word()]);
    await sync(io);
    // Brief is read first (index order), Launch plan removed after it.
    host.write('d-word', 'Later');
    host.doc('d-plan').state = 'trashed';
    // The person saves both files while the pass reads LiveDoc.
    hooks.before = async (url) => {
      if (!url.pathname.endsWith('/file')) return;
      await io.files.write(FODT, 'saved meanwhile');
      await io.files.write('/work/docs/Brief.docx', 'saved meanwhile too');
    };
    const out = await sync(io);
    expect(out.out).toContain(
      '! docs/Brief.docx: changed here and in LiveDoc while the sync ran; kept, never written over, and merged at the next sync',
    );
    expect(out.out).toContain(
      '! docs/Launch plan.fodt: gone from the link, but changed here; kept. Delete it to let it go',
    );
    expect(file(io, FODT)).toBe('saved meanwhile');
    expect(file(io, '/work/docs/Brief.docx')).toBe('saved meanwhile too');
  });

  it('never removes the old file of a move when it was edited while the pass ran', async () => {
    const { host, io, hooks } = setup([plan()]);
    await sync(io);
    host.doc('d-plan').name = 'Roadmap';
    hooks.before = async (url) => {
      if (url.pathname.endsWith('/file')) await io.files.write(FODT, 'saved meanwhile');
    };
    expect((await sync(io)).out[0]).toBe(
      '! docs/Launch plan.fodt: changed here and in LiveDoc while the sync ran; kept, never written over, and merged at the next sync',
    );
    expect(file(io, FODT)).toBe('saved meanwhile');
    expect(file(io, '/work/docs/Roadmap.fodt')).toBeUndefined();
  });

  it('writes a document that gained a tab as its native file and a mirror file', async () => {
    const doc = plan();
    doc.tabs.push({ id: 'd-plan-c', name: 'Board', rev: 1, elements: [box('b', 'x')] });
    // A drawing tab of the text document is the text document's, never a tab of its own.
    const drawn = textDoc('d-draw', 'Drawn', { folderId: 'games' });
    drawn.tabs.push({
      id: 'd-draw-d',
      name: 'Drawing',
      rev: 1,
      elements: [],
      drawingOf: 'd-draw-w',
    });
    const { io } = setup([doc, drawn]);
    await sync(io);
    expect(file(io, FODT)).toBeDefined();
    expect(file(io, '/work/docs/launch-plan.livedoc.json')).toBeDefined();
    expect(file(io, '/work/docs/INDEX.md')).toContain(
      '- Files: `Launch plan.fodt`, `launch-plan.livedoc.json`, `launch-plan.md`',
    );
    expect(file(io, '/work/docs/Drawn.fodt')).toBeDefined();
    expect(file(io, '/work/docs/drawn.livedoc.json')).toBeUndefined();
  });

  it('keeps only the other tabs in a native document’s mirror file, rewriting one that held them all', async () => {
    const doc = plan();
    doc.tabs.push({ id: 'd-plan-c', name: 'Board', rev: 1, elements: [box('b', 'x')] });
    const tab = doc.tabs[0]!;
    // Mirrored whole while its first tab was a diagram.
    delete tab.kind;
    const { io } = setup([doc]);
    await sync(io);
    const MIRROR = '/work/docs/launch-plan.livedoc.json';
    const tabsIn = () =>
      (JSON.parse(file(io, MIRROR)!) as { document: { tabs: { id: string }[] } }).document.tabs.map(
        (t) => t.id,
      );
    expect(tabsIn()).toEqual(['d-plan-w', 'd-plan-c']);
    tab.kind = 'text-document';
    tab.rev += 1;
    const out = await sync(io);
    expect(out.out).toEqual([
      '~ docs/launch-plan.livedoc.json  "Launch plan"',
      '+ docs/Launch plan.fodt  "Launch plan" · rev 2',
      '~ docs/INDEX.md',
      '2 written',
    ]);
    expect(tabsIn()).toEqual(['d-plan-c']);
    expect(file(io, '/work/docs/INDEX.md')).toContain('  - Launch plan · text-document');
    expect(file(io, '/work/docs/INDEX.md')).toContain('  - Board · diagram');
    // Its two files, each in step.
    expect((await sync(io)).out).toEqual(['2 in step']);
  });

  // native-files.md "A spreadsheet's form": every sheet tab in one file, recorded at the workbook rev.
  it('writes a spreadsheet as one .fods holding every sheet, at its workbook rev, an .xlsx as itself', async () => {
    const budget = spreadsheetDoc('d-budget', 'Budget', ['Costs', 'Totals'], { folderId: 'games' });
    budget.tabs.push({ id: 'd-budget-c', name: 'Board', rev: 1, elements: [box('b', 'x')] });
    const sales = spreadsheetDoc('d-sales', 'Sales', ['Q1'], {
      folderId: 'games',
      workbook: { format: 'xlsx', rev: 2 },
    });
    const { io, host } = setup([budget, sales], {}, '[spreadsheets]\nform = "flat"\n');
    const first = await sync(io);
    expect(first.code).toBe(0);
    expect(first.out).toEqual([
      '+ docs/budget.livedoc.json  "Budget" · 1 tab · rev 1',
      '+ docs/Budget.fods  "Budget" · rev 5',
      '+ docs/Sales.xlsx  "Sales" · rev 2',
      '~ docs/INDEX.md',
      '3 written',
    ]);
    expect(file(io, '/work/docs/Budget.fods')).toBe('fods of Budget');
    expect(recordOf(io, '/work/.livedoc/main/d-budget.json')).toMatchObject({
      tab: 'd-budget-s0',
      rev: 5,
    });
    // Its mirror file holds only the tab that is no sheet.
    const mirrored = JSON.parse(file(io, '/work/docs/budget.livedoc.json')!) as {
      document: { tabs: { id: string }[] };
    };
    expect(mirrored.document.tabs.map((t) => t.id)).toEqual(['d-budget-c']);
    expect((await sync(io)).out).toEqual(['3 in step']);
    // The workbook moving on rewrites the file at its new rev.
    host.doc('d-sales').workbook!.rev = 3;
    expect((await sync(io)).out).toEqual([
      '~ docs/Sales.xlsx  "Sales" · rev 2→3',
      '2 in step · 1 written',
    ]);
  });

  it('keeps a spreadsheet whose workbook will not answer, and writes nothing for it', async () => {
    const budget = spreadsheetDoc('d-budget', 'Budget', ['Costs'], { folderId: 'games' });
    delete budget.workbook;
    const { io } = setup([budget]);
    const out = await sync(io);
    expect(file(io, '/work/docs/Budget.fods')).toBeUndefined();
    expect(out.out).toEqual([
      '? d-budget: no document this account can open; left as it is',
      '~ docs/INDEX.md',
      '1 unreadable',
    ]);
  });

  it('keeps an empty document a mirror one, and leaves a record no adapter writes', async () => {
    const empty = hostDoc('d-empty', 'Empty', { folderId: 'games', tabs: [] });
    const notes = hostDoc('d-notes', 'Notes', { folderId: 'games', state: 'trashed' });
    const stray = SyncRecord.text({
      path: 'notes.md',
      document: 'd-notes',
      tab: 't',
      rev: 1,
      hash: `sha256:${'c'.repeat(64)}`,
    });
    const { io } = setup([empty, notes], {
      '/work/.livedoc/main/d-notes.json': stray,
      '/work/.livedoc/main/README': 'not a record',
    });
    await sync(io);
    expect(file(io, '/work/docs/empty.livedoc.json')).toBeDefined();
    expect(file(io, '/work/.livedoc/main/d-notes.json')).toBe(stray);
  });

  it('reports a purged document’s file and keeps it with its record', async () => {
    const { host, io } = setup([plan()]);
    await sync(io);
    host.doc('d-plan').state = 'purged';
    expect((await sync(io)).out[0]).toBe(
      '? docs/Launch plan.fodt: no document this account can open; left as it is',
    );
    expect(file(io, FODT)).toBeDefined();
    expect(file(io, RECORD)).toBeDefined();
  });

  it('names a record-less file it would read on a dry run, and removes a lowered record whose file is gone', async () => {
    const { io } = setup([plan()]);
    await sync(io);
    await io.files.remove(RECORD);
    expect((await sync(io, '--dry-run')).out).toEqual(['1 in step', 'dry run: nothing written']);
    await sync(io);
    await io.files.remove(FODT);
    await io.files.write('/work/.livedoc/main/zz.json', '{');
    await io.files.write('/work/livedoc.toml', toml('index'));
    expect((await sync(io)).out).toContain(
      '- "Launch plan.fodt" · level index keeps no native files',
    );
    expect(file(io, RECORD)).toBeUndefined();
  });
});
