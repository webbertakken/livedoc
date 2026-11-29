import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readDashboard, type Tab } from '@livedoc/document';
import { getDocument } from '../db';
import { createShareLink } from '../db/share';
import { listSheetHeads } from '../db/sheets';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import { spreadsheetKey } from '../linked-spreadsheets/spreadsheet-maker';
import { makeTestRouteContext } from './test-route-context';
import { handleDocuments } from './documents';

// The changeset's own write, failed on demand once the spreadsheet is made.
const failing = vi.hoisted(() => ({ write: false }));
vi.mock('../changesets/write', async (importOriginal) => {
  const real = await importOriginal<typeof import('../changesets/write')>();
  return {
    ...real,
    writeChangeset: (...args: Parameters<typeof real.writeChangeset>) => {
      if (failing.write) throw new Error('d1 down');
      return real.writeChangeset(...args);
    },
  };
});

// docs/specs/029-sheets/templates.md "Agents elsewhere": a spreadsheet template an agent lands on a tab (the MCP's
// add_tab, the CLI's replace --template) makes a spreadsheet and links it from the tab, under the editor's own rules.

const OWNER = 'user_owner';
let db: SqliteD1;

type Who = { owner?: string; shareCode?: string };

function call(method: string, path: string, body?: unknown, who: Who = {}) {
  const owner = who.owner ?? OWNER;
  const verified = owner.startsWith('user_') ? owner : null;
  return handleDocuments(
    makeTestRouteContext(method, path, {
      env: db.env,
      owner,
      sessionAccountId: verified,
      verifiedAccountId: verified,
      body,
      ...(who.shareCode ? { headers: { 'X-Share-Code': who.shareCode } } : {}),
      token: { id: 'tok_1' },
    }),
  );
}

const land = (tabId: string, template: string, who?: Who) =>
  call(
    'POST',
    `/api/documents/D/tabs/${tabId}/changesets`,
    { replace: { template, name: 'Costs' } },
    who,
  );

const tabOf = (id: string): Tab =>
  JSON.parse(db.sql.prepare('SELECT data FROM tabs WHERE id = ?').get(id)!.data as string) as Tab;
const linkedIn = (tab: Tab) =>
  readDashboard(tab.dashboard)!
    .rows.flatMap((r) => r.slots)
    .map((s) => s.content);
const spreadsheets = () =>
  (
    db.sql.prepare("SELECT id, owner_id, folder_id, name FROM documents WHERE id <> 'D'").all() as {
      id: string;
      owner_id: string;
      folder_id: string | null;
      name: string;
    }[]
  ).map((r) => ({ ...r }));

beforeEach(async () => {
  db = sqliteD1();
  vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  db.sql.exec(
    `INSERT INTO folders (id, owner_id, name, created_at, updated_at) VALUES ('f-plans', '${OWNER}', 'Plans', 1, 1)`,
  );
  const made = await call('POST', '/api/documents', {
    id: 'D',
    name: 'Plan',
    folderId: 'f-plans',
    tabs: [{ id: 't1', name: 'Board', elements: [], opensIn: 'plan' }],
  });
  expect(made.status).toBe(201);
});

afterEach(() => vi.restoreAllMocks());

describe('a spreadsheet template an agent lands', () => {
  it('makes the spreadsheet in the document’s folder, and the new tab a Dashboard linking it', async () => {
    const res = await land('t-new', 'budget-planner');
    expect(res.status).toBe(200);
    const [made] = spreadsheets();
    expect(made).toMatchObject({ owner_id: OWNER, folder_id: 'f-plans', name: 'Costs' });
    expect((await getDocument(db.env, made!.id))?.workbook).toBeTruthy();
    expect((await listSheetHeads(db.env, made!.id)).map((h) => h.title)).toEqual(['Budget']);
    const tab = tabOf('t-new');
    expect(tab).toMatchObject({ kind: 'dashboard', opensIn: 'plan', elements: [] });
    expect(linkedIn(tab)).toEqual([{ type: 'spreadsheet', documentId: made!.id }]);
    // No Plan Sheet, no sheet in the Plan document.
    expect(await listSheetHeads(db.env, 'D')).toEqual([]);
  });

  it('empties a Plan tab it lands on into that Dashboard', async () => {
    expect((await land('t1', 'timesheet')).status).toBe(200);
    expect(linkedIn(tabOf('t1'))).toEqual([
      { type: 'spreadsheet', documentId: spreadsheets()[0]!.id },
    ]);
  });

  // "On a tab": the replace is checked as any template's; a tab outside Plan refuses it.
  it('refuses a tab outside Plan, making nothing', async () => {
    expect(
      (await call('POST', '/api/documents/D/tabs/t2/changesets', { replace: { template: 'swot' } }))
        .status,
    ).toBe(200);
    const res = await land('t2', 'budget-planner');
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(await res.json<{ errors?: { details: string[] }[] }>()).toMatchObject({
      error: 'invalid_value',
      errors: [{ details: ['a spreadsheet template goes only on a tab in Plan'] }],
    });
    expect(spreadsheets()).toEqual([]);
    expect(tabOf('t2').kind).toBe('diagram');
  });

  it('makes Blank Spreadsheet a blank one', async () => {
    expect((await land('t-new', 'blank-spreadsheet')).status).toBe(200);
    const [made] = spreadsheets();
    expect((await listSheetHeads(db.env, made!.id)).map((h) => h.title)).toEqual(['Sheet1']);
  });

  it('never makes a second one on a retry: the one made before is linked again', async () => {
    await land('t-new', 'budget-planner');
    await land('t-new', 'budget-planner');
    const made = spreadsheets();
    expect(made).toHaveLength(1);
    expect(made[0]!.id).toBe(
      await spreadsheetKey(OWNER, 'D', { tabId: 't-new', template: 'budget' }),
    );
    expect(linkedIn(tabOf('t-new'))).toEqual([{ type: 'spreadsheet', documentId: made[0]!.id }]);
  });

  it('makes a fresh one when the keyed one is in the Trash', async () => {
    const key = await spreadsheetKey(OWNER, 'D', { tabId: 't-new', template: 'budget' });
    db.sql
      .exec(`INSERT INTO documents (id, owner_id, name, shareable, saved_at, created_at, trashed_at)
                 VALUES ('${key}', '${OWNER}', 'Old', 0, 1, 1, 5)`);
    expect((await land('t-new', 'budget-planner')).status).toBe(200);
    const live = db.sql
      .prepare("SELECT id FROM documents WHERE id <> 'D' AND trashed_at IS NULL")
      .all() as { id: string }[];
    expect(live).toHaveLength(1);
    expect(live[0]!.id).not.toBe(key);
    expect(linkedIn(tabOf('t-new'))).toEqual([{ type: 'spreadsheet', documentId: live[0]!.id }]);
  });

  it('removes the spreadsheet again when the tab write fails', async () => {
    const warn = vi.mocked(console.warn);
    failing.write = true;
    try {
      expect((await land('t-new', 'budget-planner')).status).toBe(503);
    } finally {
      failing.write = false;
    }
    expect(spreadsheets()).toEqual([]);
    expect(warn).toHaveBeenCalledWith(
      '[templates] spreadsheet.link_failed',
      expect.objectContaining({ documentId: 'D', why: 'write_failed' }),
    );
  });

  it('keeps the spreadsheet when the changeset is reverted: only the link goes', async () => {
    for (const tabId of ['t1', 't-new']) {
      const res = await land(tabId, 'budget-planner');
      const { changeset } = await res.json<{ changeset: { id: string } }>();
      const reverted = await call('POST', `/api/documents/D/changesets/${changeset.id}/revert`);
      expect(reverted.status).toBe(200);
      expect(tabOf(tabId)).not.toHaveProperty('dashboard');
      expect(tabOf(tabId).kind).toBeUndefined();
    }
    // The Plan tab is back as it was found, in Plan; the tab the changeset made is emptied and kept.
    expect(tabOf('t1').opensIn).toBe('plan');
    expect(tabOf('t-new').opensIn).toBeUndefined();
    expect(spreadsheets()).toHaveLength(2);
  });

  it('keeps a Dashboard changed since, when the changeset is reverted', async () => {
    const res = await land('t-new', 'budget-planner');
    const { changeset } = await res.json<{ changeset: { id: string } }>();
    const tab = tabOf('t-new');
    db.sql
      .prepare('UPDATE tabs SET data = ?, rev = rev + 1 WHERE id = ?')
      .run(JSON.stringify({ ...tab, dashboard: { rows: [] } }), 't-new');
    const reverted = await call('POST', `/api/documents/D/changesets/${changeset.id}/revert`);
    expect(reverted.status).toBe(200);
    expect(tabOf('t-new')).toMatchObject({ kind: 'dashboard', dashboard: { rows: [] } });
  });
});

describe('who it is made for', () => {
  it('gives an Editor through a share link their own, in their default folder', async () => {
    await createShareLink(db.env, 'D', 'EDITCODE', 'edit');
    const res = await land('t-new', 'budget-planner', {
      owner: 'user_guest',
      shareCode: 'EDITCODE',
    });
    expect(res.status).toBe(200);
    const [made] = spreadsheets();
    expect(made).toMatchObject({ owner_id: 'user_guest' });
    expect(made!.folder_id).not.toBe('f-plans');
  });

  it('refuses a Viewer and a Participant, making nothing', async () => {
    await createShareLink(db.env, 'D', 'VIEWCODE', 'view');
    await createShareLink(db.env, 'D', 'PARTCODE', 'participate');
    for (const shareCode of ['VIEWCODE', 'PARTCODE']) {
      const res = await land('t-new', 'budget-planner', { owner: 'user_guest', shareCode });
      expect(res.status).toBe(403);
    }
    expect(spreadsheets()).toEqual([]);
  });
});
