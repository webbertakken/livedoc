import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readDashboard, type Tab } from '@livedoc/document';
import { getDocument, getTab } from '../db';
import { listSheetHeads } from '../db/sheets';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import { makeTestRouteContext } from './test-route-context';
import { handleDocuments } from './documents';
import { asUser } from './placement-test-support';

// docs/specs/029-sheets/templates.md "Agents elsewhere": a create's spreadsheet template among other tabs, and a
// companion template's sheet, are spreadsheets of their own, made first and linked from the document's tabs.

// The document's own listing row (db/documents.ts, which the route reaches through db/index.ts), failed on demand
// once the spreadsheets are made.
const failing = vi.hoisted(() => ({ documentId: null as string | null }));
vi.mock('../db/documents', async (importOriginal) => {
  const real = await importOriginal<typeof import('../db/documents')>();
  return {
    ...real,
    upsertDocumentMeta: (...args: Parameters<typeof real.upsertDocumentMeta>) => {
      if (args[1].id === failing.documentId) throw new Error('d1 down');
      return real.upsertDocumentMeta(...args);
    },
  };
});

let db: SqliteD1;

function create(tabs: unknown[], extra: Record<string, unknown> = {}) {
  return handleDocuments(
    makeTestRouteContext('POST', '/api/documents', {
      env: db.env,
      ...asUser('user_alice'),
      body: { id: 'd1', name: 'Shop', tabs, ...extra },
    }),
  );
}

const others = () =>
  (
    db.sql.prepare("SELECT id, owner_id, name FROM documents WHERE id <> 'd1'").all() as {
      id: string;
      owner_id: string;
      name: string;
    }[]
  ).map((r) => ({ ...r }));
const linked = (tab: Tab | null) =>
  readDashboard(tab?.dashboard)!
    .rows.flatMap((r) => r.slots)
    .map((s) => s.content);
const tabsOf = async (id: string) =>
  ((await getDocument(db.env, id))?.tabs ?? []) as { id: string; name: string; kind?: string }[];

beforeEach(() => {
  db = sqliteD1();
  vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  failing.documentId = null;
  vi.restoreAllMocks();
});

describe('a spreadsheet template among other tabs', () => {
  it('makes the spreadsheet and the tab a Dashboard linking it', async () => {
    const res = await create([
      { id: 't1', name: 'Arch', mermaid: 'flowchart LR\n  a --> b' },
      { id: 't2', name: 'Tab 2', template: 'budget-planner' },
    ]);
    expect(res.status).toBe(201);
    const [made] = others();
    expect(made).toMatchObject({ owner_id: 'user_alice', name: 'Budget' });
    expect((await listSheetHeads(db.env, made!.id)).map((h) => h.title)).toEqual(['Budget']);
    const tab = await getTab(db.env, 'd1', 't2');
    expect(tab).toMatchObject({ name: 'Budget', kind: 'dashboard', opensIn: 'plan', elements: [] });
    expect(linked(tab)).toEqual([{ type: 'spreadsheet', documentId: made!.id }]);
    // No sheet in the document itself.
    expect(await listSheetHeads(db.env, 'd1')).toEqual([]);
  });

  it('names the spreadsheet after a tab with a name of its own', async () => {
    await create([
      { id: 't1', name: 'Arch', mermaid: 'flowchart LR\n  a --> b' },
      { id: 't2', name: 'Costs', template: 'budget-planner' },
    ]);
    expect(others()[0]!.name).toBe('Costs');
  });

  it('makes no second one when the create is sent again', async () => {
    const tabs = [
      { id: 't1', name: 'Arch', mermaid: 'flowchart LR\n  a --> b' },
      { id: 't2', name: 'Tab 2', template: 'timesheet' },
    ];
    expect((await create(tabs)).status).toBe(201);
    expect((await create(tabs)).status).toBe(201);
    expect(others()).toHaveLength(1);
    expect(linked(await getTab(db.env, 'd1', 't2'))).toEqual([
      { type: 'spreadsheet', documentId: others()[0]!.id },
    ]);
  });

  it('removes the spreadsheet again when the create then fails, logging why', async () => {
    failing.documentId = 'd1';
    await expect(
      create([
        { id: 't1', name: 'Arch', mermaid: 'flowchart LR\n  a --> b' },
        { id: 't2', name: 'Tab 2', template: 'budget-planner' },
      ]),
    ).rejects.toThrow('d1 down');
    expect(others()).toEqual([]);
    expect(console.warn).toHaveBeenCalledWith(
      '[templates] spreadsheet.link_failed',
      expect.objectContaining({ documentId: 'd1', why: 'd1_failed', count: 1 }),
    );
  });
});

describe('a companion template', () => {
  it('makes its sheet a spreadsheet, linked from a Dashboard after the drawing', async () => {
    expect((await create([{ id: 't1', name: 'Tab 1', template: 'threat-model' }])).status).toBe(
      201,
    );
    const [made] = others();
    expect(made).toMatchObject({ name: 'Threat Register' });
    expect((await listSheetHeads(db.env, made!.id)).length).toBe(1);
    const tabs = await tabsOf('d1');
    expect(tabs.map((t) => [t.name, t.kind ?? null])).toEqual([
      ['Tab 1', null],
      ['Threat Register', 'dashboard'],
    ]);
    expect(linked(await getTab(db.env, 'd1', tabs[1]!.id))).toEqual([
      { type: 'spreadsheet', documentId: made!.id },
    ]);
    expect(await listSheetHeads(db.env, 'd1')).toEqual([]);
  });
});
