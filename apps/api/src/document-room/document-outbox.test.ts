import type { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Body, TextDocument, TextDocumentState } from '@livedoc/text-documents';
import { appendLiveTabUpdate } from '../live-tabs/live-tab-store';
import { TEXT_DOCUMENT_LIVE_TAB } from '../text-documents/text-document-live-tab';
import { Mark, PdfLiveChanges } from '@livedoc/pdf-documents';
import { PDF_LIVE_TAB } from '../pdf-documents/pdf-live-tab';
import { DRAIN_TABS, drainOutbox, PUSH_CONCURRENCY } from './document-outbox';
import { capSearchText } from '../db/content-search';
import { harness } from './test-outbox-harness';

// The drain (docs/specs/006-document/document-storage.md "The outbox"): its bounds, its concurrency, its
// retry, a key written again during a drain, and G2 (nothing lands in D1 once the document's row is gone). The room's
// SQLite and D1 are separate databases here, as they are in production.

const D = 'doc-1';

const thread = (id: string) => ({
  id,
  type: 'shape',
  shape: 'square',
  x: 0,
  y: 0,
  width: 10,
  height: 10,
  label: id,
  commentThread: {
    comments: [{ id: 'c1', text: 'hi', createdAt: 1, authorName: 'A', authorColor: '#000' }],
    resolved: false,
  },
});

function addTabs(room: DatabaseSync, count: number, from = 0): void {
  for (let i = from; i < from + count; i++) {
    room
      .prepare('INSERT INTO tabs (id, name, data, updated_at, rev) VALUES (?, ?, ?, 1, 1)')
      .run(`t${i}`, `Tab ${i}`, JSON.stringify({ elements: [thread(`e${i}`)] }));
    room
      .prepare(
        'INSERT INTO document_tabs (document_id, tab_id, order_index, added_at) VALUES (?, ?, ?, 1)',
      )
      .run(D, `t${i}`, i);
  }
}

const outboxKeys = (room: DatabaseSync) =>
  (
    room.prepare('SELECT kind, key FROM outbox ORDER BY id').all() as {
      kind: string;
      key: string;
    }[]
  ).map((r) => `${r.kind}:${r.key}`);

const threadTabs = (d1: DatabaseSync) =>
  (
    d1
      .prepare('SELECT tab_id FROM collab_threads WHERE document_id = ? ORDER BY tab_id')
      .all(D) as {
      tab_id: string;
    }[]
  ).map((r) => r.tab_id);

// The tab a batch's unit is for: a tab unit's first statement deletes that tab's collab_actions.
const tabOf = (sql: string[], binds: unknown[][]): string | null =>
  sql[0]?.includes('DELETE FROM collab_actions') ? (binds[0]?.[1] as string) : null;

const info = vi.spyOn(console, 'info').mockImplementation(() => {});
const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
beforeEach(() => {
  info.mockClear();
  warn.mockClear();
});
afterAll(() => {
  info.mockRestore();
  warn.mockRestore();
});

describe('drainOutbox', () => {
  it('pushes at most DRAIN_TABS tab units a drain and says more are owed', async () => {
    const { env, room, d1 } = harness(D);
    addTabs(room, DRAIN_TABS + 20);
    const first = await drainOutbox(env, D);
    expect(first).toMatchObject({ units: DRAIN_TABS + 1, failed: 0, more: true });
    expect(outboxKeys(room)).toHaveLength(20);
    expect(threadTabs(d1)).toHaveLength(DRAIN_TABS);
    const second = await drainOutbox(env, D);
    expect(second).toMatchObject({ units: 20, failed: 0, more: false });
    expect(outboxKeys(room)).toEqual([]);
    expect(threadTabs(d1)).toHaveLength(DRAIN_TABS + 20);
    expect(info).toHaveBeenCalledWith(`[outbox] drained id=${D} units=20 keys=20 more=false`);
  });

  it('keeps at most PUSH_CONCURRENCY batches in flight', async () => {
    const { env, room, onBatch } = harness(D);
    addTabs(room, 20);
    let inFlight = 0;
    let most = 0;
    onBatch(async () => {
      inFlight++;
      most = Math.max(most, inFlight);
      await new Promise((r) => setTimeout(r, 1));
      inFlight--;
    });
    await drainOutbox(env, D);
    expect(most).toBe(PUSH_CONCURRENCY);
  });

  it("keeps a failed unit's keys for the retry, and drops the rest", async () => {
    const { env, room, d1, onBatch } = harness(D);
    addTabs(room, 3);
    let fail = true;
    onBatch((sql, binds) => {
      if (fail && tabOf(sql, binds) === 't1') throw new Error('D1 down');
    });
    const first = await drainOutbox(env, D);
    expect(first).toMatchObject({ units: 3, failed: 1, more: false });
    expect(outboxKeys(room)).toEqual(['tab:t1']);
    expect(warn).toHaveBeenCalledWith(
      `[outbox] unit failed id=${D} unit=tab:t1`,
      expect.any(Error),
    );
    expect(threadTabs(d1)).toEqual(['t0', 't2']);
    fail = false;
    expect(await drainOutbox(env, D)).toMatchObject({ units: 1, failed: 0 });
    expect(outboxKeys(room)).toEqual([]);
    expect(threadTabs(d1)).toEqual(['t0', 't1', 't2']);
  });

  it('keeps a key written again while its unit was pushed', async () => {
    const { env, room, onBatch } = harness(D);
    addTabs(room, 2);
    onBatch((sql, binds) => {
      if (tabOf(sql, binds) === 't0') room.exec("UPDATE tabs SET name = 'Renamed' WHERE id = 't0'");
    });
    await drainOutbox(env, D);
    expect(outboxKeys(room)).toContain('tab:t0');
    expect(outboxKeys(room)).not.toContain('tab:t1');
  });

  it("writes nothing once the document's D1 row is gone, and drops its keys (G2)", async () => {
    const { env, room, d1 } = harness(D);
    addTabs(room, 2);
    d1.exec(`DELETE FROM documents WHERE id = '${D}'`);
    const result = await drainOutbox(env, D);
    expect(result).toMatchObject({ failed: 0, more: false });
    expect(outboxKeys(room)).toEqual([]);
    expect(threadTabs(d1)).toEqual([]);
    expect(d1.prepare('SELECT * FROM document_images WHERE document_id = ?').all(D)).toEqual([]);
    expect(d1.prepare('SELECT * FROM inbox_cards WHERE document_id = ?').all(D)).toEqual([]);
  });

  it('pushes nothing with nothing owed', async () => {
    const { env, room, onBatch } = harness(D);
    room.exec('DELETE FROM outbox');
    const batches = vi.fn();
    onBatch(batches);
    expect(await drainOutbox(env, D)).toEqual({ keys: 0, units: 0, failed: 0, more: false });
    expect(batches).not.toHaveBeenCalled();
  });

  it('pushes the content summary and the saved time to the listing', async () => {
    const { env, room, d1 } = harness(D);
    addTabs(room, 2);
    await drainOutbox(env, D);
    const row = d1
      .prepare('SELECT content_summary, saved_at FROM documents WHERE id = ?')
      .get(D) as {
      content_summary: string;
      saved_at: number;
    };
    expect(JSON.parse(row.content_summary)).toMatchObject({ v: 1, tabs: 2, hasContent: true });
    expect(row.saved_at).toBe(5);
  });
});

describe('the content search rows the drain writes', () => {
  const searchRows = (d1: DatabaseSync) =>
    d1
      .prepare(
        'SELECT tab_id, tab_name, text FROM content_search WHERE document_id = ? ORDER BY tab_id',
      )
      .all(D)
      .map((r) => ({ ...r }));

  it("writes each tab's search text, its sheets' inputs included", async () => {
    const { env, room, d1 } = harness(D);
    addTabs(room, 1);
    room.exec(`INSERT INTO sheets (document_id, id, tab_id, title, layout, rev, created_at, updated_at, updated_by)
      VALUES ('${D}', 's1', 't0', 'Budget', '{"rows":["r1"],"cols":["c1","c2"]}', 1, 1, 1, '{}');
      INSERT INTO sheet_cells (document_id, sheet_id, row_id, col_id, input)
      VALUES ('${D}', 's1', 'r1', 'c1', '{"s":"Rent"}'), ('${D}', 's1', 'r1', 'c2', '{"f":{"src":"=1"}}');
      INSERT INTO sheet_refs (tab_id, sheet_id) VALUES ('t0', 's1');`);
    await drainOutbox(env, D);
    expect(searchRows(d1)).toEqual([
      { tab_id: 't0', tab_name: 'Tab 0', text: 'Tab 0\ne0\nhi\nRent' },
    ]);
  });

  it('re-indexes a tab when a cell of a sheet it references changes', async () => {
    const { env, room, d1 } = harness(D);
    addTabs(room, 1);
    room.exec(`INSERT INTO sheets (document_id, id, tab_id, title, layout, rev, created_at, updated_at, updated_by)
      VALUES ('${D}', 's1', 't0', 'Budget', '{"rows":["r1"],"cols":["c1"]}', 1, 1, 1, '{}');
      INSERT INTO sheet_refs (tab_id, sheet_id) VALUES ('t0', 's1');`);
    await drainOutbox(env, D);
    room.exec(
      `INSERT INTO sheet_cells (document_id, sheet_id, row_id, col_id, input) VALUES ('${D}', 's1', 'r1', 'c1', '{"s":"Groceries"}')`,
    );
    expect(outboxKeys(room)).toContain('tab:t0');
    await drainOutbox(env, D);
    expect(searchRows(d1)[0]?.text).toContain('Groceries');
  });

  // docs/specs/013-workspace/content-search.md "What is searched": a spreadsheet's sheet tab is its sheet.
  describe("of a spreadsheet's sheet tab", () => {
    function spreadsheet(room: DatabaseSync): void {
      room
        .prepare('INSERT INTO tabs (id, name, data, updated_at, rev) VALUES (?, ?, ?, 1, 1)')
        .run('t0', 'Budget', JSON.stringify({ kind: 'spreadsheet' }));
      room.exec(`INSERT INTO document_tabs (document_id, tab_id, order_index, added_at) VALUES ('${D}', 't0', 0, 1);
        INSERT INTO workbook (document_id, format, settings, created_at, updated_at) VALUES ('${D}', 'xlsx', '{}', 1, 1);
        INSERT INTO sheets (document_id, id, tab_id, title, layout, rev, created_at, updated_at, updated_by)
        VALUES ('${D}', 's1', 't0', 'Budget', '{"rows":["r1"],"cols":["c1"]}', 1, 1, 1, '{}');`);
    }

    it("writes its sheet's inputs, which no element references", async () => {
      const { env, room, d1 } = harness(D);
      spreadsheet(room);
      room.exec(
        `INSERT INTO sheet_cells (document_id, sheet_id, row_id, col_id, input) VALUES ('${D}', 's1', 'r1', 'c1', '{"s":"Mortgage"}')`,
      );
      await drainOutbox(env, D);
      expect(searchRows(d1)).toEqual([
        { tab_id: 't0', tab_name: 'Budget', text: 'Budget\nMortgage' },
      ]);
    });

    it('re-indexes it when a cell is written', async () => {
      const { env, room, d1 } = harness(D);
      spreadsheet(room);
      await drainOutbox(env, D);
      room.exec(
        `INSERT INTO sheet_cells (document_id, sheet_id, row_id, col_id, input) VALUES ('${D}', 's1', 'r1', 'c1', '{"s":"Groceries"}')`,
      );
      expect(outboxKeys(room)).toContain('tab:t0');
      await drainOutbox(env, D);
      expect(searchRows(d1)[0]?.text).toContain('Groceries');
    });

    it('reads its rows only as far as the search text’s cap needs, page by page', async () => {
      const { env, room, d1 } = harness(D);
      spreadsheet(room);
      const rows = Array.from({ length: 2_500 }, (_, i) => `r${i}`);
      const item = (i: number) => `Item ${String(i).padStart(4, '0')} groceries`;
      room
        .prepare("UPDATE sheets SET layout = ? WHERE id = 's1'")
        .run(JSON.stringify({ rows, cols: ['c1'] }));
      const cell = room.prepare(
        `INSERT INTO sheet_cells (document_id, sheet_id, row_id, col_id, input) VALUES ('${D}', 's1', ?, 'c1', ?)`,
      );
      rows.forEach((r, i) => cell.run(r, JSON.stringify({ s: item(i) })));
      const info = vi.spyOn(console, 'info').mockImplementation(() => {});
      await drainOutbox(env, D);
      const whole = ['Budget', ...rows.map((_, i) => item(i))].join('\n');
      expect(searchRows(d1)[0]?.text).toBe(capSearchText(whole).text);
      // 2,000 rows of 20 characters fill the 32,768: the third page is never read.
      expect(info).toHaveBeenCalledWith('[search] sheet.inputs.read', {
        sheetId: 's1',
        rows: 2_000,
        of: 2_500,
      });
      info.mockRestore();
    });

    it('reads only the rows holding cells, however many rows the sheet has', async () => {
      const { env, room, d1 } = harness(D);
      spreadsheet(room);
      const rows = Array.from({ length: 50_000 }, (_, i) => `r${i}`);
      room
        .prepare("UPDATE sheets SET layout = ? WHERE id = 's1'")
        .run(JSON.stringify({ rows, cols: ['c1'] }));
      room.exec(
        `INSERT INTO sheet_cells (document_id, sheet_id, row_id, col_id, input) VALUES ('${D}', 's1', 'r49999', 'c1', '{"s":"Last"}')`,
      );
      const info = vi.spyOn(console, 'info').mockImplementation(() => {});
      await drainOutbox(env, D);
      expect(searchRows(d1)[0]?.text).toBe('Budget\nLast');
      expect(info).toHaveBeenCalledWith('[search] sheet.inputs.read', {
        sheetId: 's1',
        rows: 1,
        of: 1,
      });
      info.mockRestore();
    });

    it("leaves out a sheet made on a diagram's Sheet tab that no element frames any more", async () => {
      const { env, room, d1 } = harness(D);
      addTabs(room, 1);
      room.exec(`INSERT INTO sheets (document_id, id, tab_id, title, layout, rev, created_at, updated_at, updated_by)
        VALUES ('${D}', 's1', 't0', 'Old', '{"rows":["r1"],"cols":["c1"]}', 1, 1, 1, '{}');
        INSERT INTO sheet_cells (document_id, sheet_id, row_id, col_id, input) VALUES ('${D}', 's1', 'r1', 'c1', '{"s":"Gone"}');`);
      await drainOutbox(env, D);
      expect(searchRows(d1)[0]?.text).not.toContain('Gone');
    });
  });

  it('deletes the row of a tab that has gone', async () => {
    const { env, room, d1 } = harness(D);
    addTabs(room, 2);
    await drainOutbox(env, D);
    room.exec("DELETE FROM document_tabs WHERE tab_id = 't1'");
    room.exec("DELETE FROM tabs WHERE id = 't1'");
    await drainOutbox(env, D);
    expect(searchRows(d1).map((r) => r.tab_id)).toEqual(['t0']);
  });

  // docs/specs/013-workspace/content-search.md "What is searched": a PDF's pages, parted by page breaks.
  describe('of a PDF document', () => {
    const BLOB = 'a'.repeat(64);
    function pdfTab(room: DatabaseSync): void {
      room
        .prepare('INSERT INTO tabs (id, name, data, updated_at, rev) VALUES (?, ?, ?, 1, 1)')
        .run('pd', 'Contract', JSON.stringify({ kind: 'pdf', elements: [], blob: BLOB, size: 9 }));
      room
        .prepare(
          'INSERT INTO document_tabs (document_id, tab_id, order_index, added_at) VALUES (?, ?, 0, 1)',
        )
        .run(D, 'pd');
    }

    it("indexes the stored file's pages as the room read them, each page's marks with it", async () => {
      const { env, room, d1 } = harness(D);
      pdfTab(room);
      room
        .prepare('INSERT INTO pdf_file_readings (blob, reading, read_at) VALUES (?, ?, 1)')
        .run(
          BLOB,
          JSON.stringify({
            state: 'read',
            names: ['p:3', 'p:7'],
            texts: ['Terms', 'Signatures'],
            signed: false,
          }),
        );
      const live = PdfLiveChanges.load();
      PdfLiveChanges.addMark(
        live,
        Mark.highlight({
          id: 'a',
          page: 'p:3',
          quads: [[72, 716, 300, 716, 72, 700, 300, 700]],
          text: 'net 30',
          colour: '#fdf1a9',
          opacity: 1,
          author: 'Ada',
          createdAt: 1,
        })!,
      );
      await appendLiveTabUpdate(env, PDF_LIVE_TAB, 'pd', PdfLiveChanges.encode(live));
      await drainOutbox(env, D);
      expect(searchRows(d1)).toEqual([
        { tab_id: 'pd', tab_name: 'Contract', text: 'Contract\n\fTerms\nnet 30\fSignatures' },
      ]);
    });

    it('indexes a protected PDF by its name only', async () => {
      const { env, room, d1 } = harness(D);
      pdfTab(room);
      room
        .prepare('INSERT INTO pdf_file_readings (blob, reading, read_at) VALUES (?, ?, 1)')
        .run(BLOB, JSON.stringify({ state: 'protected' }));
      await drainOutbox(env, D);
      expect(searchRows(d1)).toEqual([{ tab_id: 'pd', tab_name: 'Contract', text: 'Contract' }]);
    });
  });

  // docs/specs/034-text-documents/live-editing-and-storage.md "The digest" and "The outbox".
  describe('of a text document', () => {
    function textDocumentTab(room: DatabaseSync): void {
      room
        .prepare('INSERT INTO tabs (id, name, data, updated_at, rev) VALUES (?, ?, ?, 1, 1)')
        .run('td', 'Notes', '{"kind":"text-document","format":"odf","elements":[]}');
      room
        .prepare(
          'INSERT INTO document_tabs (document_id, tab_id, order_index, added_at) VALUES (?, ?, 0, 1)',
        )
        .run(D, 'td');
    }
    const digestOf = (room: DatabaseSync) => ({
      ...(room
        .prepare('SELECT characters, words, pages, has_content FROM text_document_digest')
        .get() as object),
    });

    it('queues the tab for every stored update, then indexes its body and keeps its digest', async () => {
      const { env, room, d1 } = harness(D);
      textDocumentTab(room);
      await drainOutbox(env, D);
      await appendLiveTabUpdate(
        env,
        TEXT_DOCUMENT_LIVE_TAB,
        'td',
        TextDocumentState.fromBody(Body.of('Two words')),
      );
      expect(outboxKeys(room)).toContain('tab:td');
      await drainOutbox(env, D);
      expect(searchRows(d1)).toEqual([
        { tab_id: 'td', tab_name: 'Notes', text: 'Notes\nTwo words' },
      ]);
      expect(digestOf(room)).toEqual({ characters: 9, words: 2, pages: 1, has_content: 1 });
      // The digest queues the summary, so the listing learns the document has content on the next drain.
      expect(outboxKeys(room)).toContain('summary:');
    });

    // "Saved": each rebuild of the digest marks the document saved, for Modified and the thumbnail.
    it('marks the document saved when it rebuilds the digest', async () => {
      const { env, room } = harness(D);
      textDocumentTab(room);
      room.prepare('UPDATE document SET saved_at = 1 WHERE id = ?').run(D);
      await appendLiveTabUpdate(
        env,
        TEXT_DOCUMENT_LIVE_TAB,
        'td',
        TextDocumentState.fromBody(Body.of('Later')),
      );
      const before = Date.now();
      await drainOutbox(env, D);
      const row = room.prepare('SELECT saved_at FROM document WHERE id = ?').get(D) as {
        saved_at: number;
      };
      expect(row.saved_at).toBeGreaterThanOrEqual(before);
    });

    it('digests an empty text document as no content', async () => {
      const { env, room } = harness(D);
      textDocumentTab(room);
      await drainOutbox(env, D);
      expect(digestOf(room)).toEqual({ characters: 0, words: 0, pages: 1, has_content: 0 });
    });

    // docs/specs/006-document/document-storage.md D8: the tabs' units are built before the document's, so the image
    // references a text document's digest writes reach the image index in the same drain.
    it('pushes the images its digest finds in the drain that finds them', async () => {
      const { env, room, d1 } = harness(D);
      textDocumentTab(room);
      await drainOutbox(env, D);
      const blank = TextDocument.blank();
      await appendLiveTabUpdate(
        env,
        TEXT_DOCUMENT_LIVE_TAB,
        'td',
        TextDocumentState.fromDocument({
          ...blank,
          body: [
            {
              type: 'paragraph',
              style: blank.styles[0]!.id,
              props: {},
              inlines: [{ type: 'picture', media: 'k1', width: 10, height: 10, props: {} }],
            },
          ],
          media: { k1: { mediaType: 'image/png', image: 'img-1' } },
        }),
      );
      // The document's images are owed too, as a file just read into a new document leaves them.
      room
        .prepare("INSERT OR IGNORE INTO outbox (document_id, kind, key) VALUES (?, 'images', '')")
        .run(D);
      await drainOutbox(env, D);
      expect(
        d1
          .prepare('SELECT image_id FROM document_images WHERE document_id = ?')
          .all(D)
          .map((r) => r.image_id),
      ).toEqual(['img-1']);
    });

    // docs/specs/013-workspace/content-search.md "What is searched": a drawing tab's words are its text document's.
    describe('and its drawing tabs', () => {
      function drawingTab(room: DatabaseSync, id: string, label: string, order: number): void {
        room
          .prepare(
            'INSERT INTO tabs (id, name, data, updated_at, rev, drawing_of) VALUES (?, ?, ?, 1, 1, ?)',
          )
          .run(
            id,
            `Drawing ${order}`,
            JSON.stringify({
              elements: [{ id: `e${id}`, type: 'text', x: 0, y: 0, width: 9, height: 9, label }],
            }),
            'td',
          );
        room
          .prepare(
            'INSERT INTO document_tabs (document_id, tab_id, order_index, added_at) VALUES (?, ?, ?, 1)',
          )
          .run(D, id, order);
      }

      it('indexes their words in the text document row, and gives them no row of their own', async () => {
        const { env, room, d1 } = harness(D);
        textDocumentTab(room);
        drawingTab(room, 'd2', 'Second sketch', 2);
        drawingTab(room, 'd1', 'First sketch', 1);
        await appendLiveTabUpdate(
          env,
          TEXT_DOCUMENT_LIVE_TAB,
          'td',
          TextDocumentState.fromBody(Body.of('Two words')),
        );
        await drainOutbox(env, D);
        expect(searchRows(d1)).toEqual([
          {
            tab_id: 'td',
            tab_name: 'Notes',
            text: 'Notes\nTwo words\nFirst sketch\nSecond sketch',
          },
        ]);
      });

      it("writes the text document's row again when a drawing changes", async () => {
        const { env, room, d1 } = harness(D);
        textDocumentTab(room);
        drawingTab(room, 'd1', 'First sketch', 1);
        await drainOutbox(env, D);
        room.prepare('UPDATE tabs SET data = ?, rev = rev + 1 WHERE id = ?').run(
          JSON.stringify({
            elements: [
              { id: 'ed1', type: 'text', x: 0, y: 0, width: 9, height: 9, label: 'Redrawn' },
            ],
          }),
          'd1',
        );
        // Only the drawing is queued: its unit writes its text document's row.
        expect(outboxKeys(room)).toContain('tab:d1');
        expect(outboxKeys(room)).not.toContain('tab:td');
        await drainOutbox(env, D);
        expect(searchRows(d1)).toEqual([
          { tab_id: 'td', tab_name: 'Notes', text: 'Notes\nRedrawn' },
        ]);
      });
    });
  });

  it("writes the cards' text under ~items, and deletes it with the last card", async () => {
    const { env, room, d1 } = harness(D);
    room.exec(`INSERT INTO items (document_id, id, type, item_key, rank, fields, rev, created_at, updated_at, created_by, updated_by)
      VALUES ('${D}', 'i1', 'task', 1, 'a', '{"title":"Fix the boiler","status":"todo"}', 1, 1, 1, 'o', 'o')`);
    await drainOutbox(env, D);
    expect(searchRows(d1)).toEqual([{ tab_id: '~items', tab_name: '', text: 'Fix the boiler' }]);
    room.exec("DELETE FROM items WHERE id = 'i1'");
    await drainOutbox(env, D);
    expect(searchRows(d1)).toEqual([]);
  });
});
