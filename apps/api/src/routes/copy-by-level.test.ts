import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import { handleDocuments } from './documents';
import { makeTestRouteContext } from './test-route-context';

// A copy is its maker's to edit, so whoever may not edit the source copies it without what an Editor alone may show:
// a hidden layer (docs/specs/006-document/layers.md "Who takes a hidden layer"), the ideas of a closed box and the picks
// of a card not revealed (docs/specs/012-collaboration/idea-box.md "In a copy").

const TAB = JSON.stringify({
  elements: [
    { id: 'e1', type: 'shape', shape: 'square', label: 'Our team', layerId: 'l1' },
    { id: 'e2', type: 'shape', shape: 'square', label: 'For me alone', layerId: 'l2' },
    {
      id: 'box',
      type: 'shape',
      shape: 'idea-box',
      layerId: 'l1',
      ideaCards: [{ id: 'i1', text: 'Stop on Fridays' }],
    },
    {
      id: 'card',
      type: 'shape',
      shape: 'estimate',
      layerId: 'l1',
      responses: [{ participantId: 'p1', value: 'thirteen', at: 1 }],
    },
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
      `INSERT INTO tabs (id, name, data, element_count, updated_at) VALUES ('t1', 'One', ?, 4, 1)`,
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

async function copyOf(code: string) {
  const made = await ask('POST', '/api/documents/d1/copy', code);
  expect(made.status).toBe(201);
  const { document } = await made.json<{ document: { id: string; tabs: { id: string }[] } }>();
  return { id: document.id, tabId: document.tabs[0]!.id };
}

async function copiedTab(code: string) {
  const { id, tabId } = await copyOf(code);
  return (await ask('GET', `/api/documents/${id}/tabs/${tabId}`)).text();
}

// As the copy's own store holds it: a read of the tab seals the picks for everyone.
async function storedTab(code: string) {
  const { tabId } = await copyOf(code);
  return (db.sql.prepare('SELECT data FROM tabs WHERE id = ?').get(tabId) as { data: string }).data;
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

// What the copy may serve is what it took (docs/specs/009-elements/images.md "Carried by a copy").
describe('the pictures a copy may serve', () => {
  const picture = (id: string, imageId: string, layerId: string) => ({
    id,
    type: 'image',
    imageId,
    layerId,
  });

  beforeEach(async () => {
    const tab = JSON.parse(TAB) as { elements: unknown[] };
    tab.elements.push(
      picture('p1', 'on-both', 'l1'),
      picture('p2', 'on-both', 'l2'),
      picture('p3', 'hidden', 'l2'),
    );
    db.sql
      .prepare("UPDATE tabs SET data = ?, rev = rev + 1 WHERE id = 't1'")
      .run(JSON.stringify(tab));
    db.sql.exec(`
      INSERT INTO image_refs (tab_id, image_id) VALUES ('t1', 'on-both'), ('t1', 'hidden');
      INSERT INTO images (id, owner_id, content_type, byte_size, width, height, sha256, created_at) VALUES
        ('on-both', 'owner', 'image/png', 1, 1, 1, 'a', 1), ('hidden', 'owner', 'image/png', 1, 1, 1, 'b', 1);
    `);
    await db.flush();
  });

  const grantedTo = async (code: string) => {
    const { id } = await copyOf(code);
    return (
      db.sql
        .prepare('SELECT image_id FROM image_grants WHERE document_id = ? ORDER BY image_id')
        .all(id) as { image_id: string }[]
    ).map((row) => row.image_id);
  };

  it.each(['VIEW', 'PART'])(
    'leave out what only a hidden layer shows on a %s link',
    async (code) => {
      expect(await grantedTo(code)).toEqual(['on-both']);
    },
  );

  it('are all of them for an Editor', async () => {
    expect(await grantedTo('EDIT')).toEqual(['hidden', 'on-both']);
  });
});

describe('a copy of a tab with a closed idea box and an unrevealed estimate card', () => {
  it.each(['VIEW', 'PART'])('leaves both empty on a %s link', async (code) => {
    const tab = await storedTab(code);
    expect(tab).toContain('idea-box');
    expect(tab).toContain('estimate');
    expect(tab).not.toContain('Stop on Fridays');
    expect(tab).not.toContain('thirteen');
  });

  it('keeps what they hold for an Editor, who may open them', async () => {
    const tab = await storedTab('EDIT');
    expect(tab).toContain('Stop on Fridays');
    expect(tab).toContain('thirteen');
  });
});
