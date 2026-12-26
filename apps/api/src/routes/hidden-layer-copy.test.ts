import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import { handleDocuments } from './documents';
import { makeTestRouteContext } from './test-route-context';

// docs/specs/006-document/layers.md "Who takes a hidden layer": a copy is its maker's to edit, so a hidden layer in it
// would be one press of the eye away. Whoever may not edit the source copies it without.

const TAB = JSON.stringify({
  elements: [
    { id: 'e1', type: 'shape', shape: 'square', label: 'Our team', layerId: 'l1' },
    { id: 'e2', type: 'shape', shape: 'square', label: 'For me alone', layerId: 'l2' },
  ],
  layers: [
    { id: 'l1', name: 'Base' },
    { id: 'l2', name: 'Mine', visible: false },
  ],
});

let db: SqliteD1;

beforeEach(async () => {
  vi.spyOn(console, 'info').mockImplementation(() => undefined);
  db = sqliteD1();
  db.sql.exec(`
    INSERT INTO documents (id, owner_id, name, shareable, saved_at, created_at) VALUES ('d1', 'owner', 'Plan', 1, 1, 1);
    INSERT INTO share_links (code, document_id, role, level, created_at) VALUES ('EDIT', 'd1', 'edit', 'edit', 1);
    INSERT INTO share_links (code, document_id, role, level, created_at) VALUES ('PART', 'd1', 'view', 'participate', 2);
    INSERT INTO share_links (code, document_id, role, level, created_at) VALUES ('VIEW', 'd1', 'view', 'view', 3);
  `);
  db.sql
    .prepare(
      `INSERT INTO tabs (id, name, data, element_count, updated_at) VALUES ('t1', 'One', ?, 2, 1)`,
    )
    .run(TAB);
  db.sql.exec(
    "INSERT INTO document_tabs (document_id, tab_id, order_index, added_at) VALUES ('d1', 't1', 0, 1)",
  );
  await db.flush();
});

afterEach(() => vi.restoreAllMocks());

const ask = (method: string, path: string, code?: string) =>
  handleDocuments(
    makeTestRouteContext(method, path, {
      env: db.env,
      owner: 'visitor',
      ...(method === 'POST' ? { body: {} } : {}),
      headers: code ? { 'X-Share-Code': code } : {},
    }),
  );

async function copiedTab(code: string) {
  const made = await ask('POST', '/api/documents/d1/copy', code);
  expect(made.status).toBe(201);
  const { document } = await made.json<{ document: { id: string; tabs: { id: string }[] } }>();
  return (await ask('GET', `/api/documents/${document.id}/tabs/${document.tabs[0]!.id}`)).text();
}

describe('a copy of a tab with a hidden layer', () => {
  it.each(['VIEW', 'PART'])('leaves the layer out on a %s link', async (code) => {
    const tab = await copiedTab(code);
    expect(tab).toContain('Our team');
    expect(tab).not.toContain('For me alone');
    expect(tab).not.toContain('Mine');
  });

  it('keeps it for an Editor, who sees the Layers panel', async () => {
    expect(await copiedTab('EDIT')).toContain('For me alone');
  });
});
