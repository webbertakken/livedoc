import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SHEET_CELLS_MAX, SHEET_WRITE_CELLS_MAX } from '@livedoc/sheets';
import { WRITES_PAUSED_UNTIL_HEADER } from '@livedoc/api-schema';
import { base64OfBytes } from '@livedoc/text-documents';
import { createWsTicket } from '../db';
import { nodeDocumentSql } from '../test-document-sql';
import { PAYER_GRACE_ROWS, PAYER_ROWS_PER_DAY } from './ceilings';
import { EVERYONE } from './ledger';
import { guestPayer, Payer } from './payer';
import { ROOM_HOLDS_ROWS } from './room-rows';
import { docsNu, planWithSheet, SHEET, typing, type Caller } from './test-visitors';
import { rowsToKeep } from './weigh';

// docs/specs/016-platform/written-rows.md "Ceilings", on the real worker, its real rooms and its real counters.

const IP = '203.0.113.7';

beforeEach(() => {
  for (const level of ['info', 'warn', 'log', 'error'] as const)
    vi.spyOn(console, level).mockImplementation(() => {});
});
afterEach(() => void vi.restoreAllMocks());

const cellsOf = (site: ReturnType<typeof docsNu>, id: string): number =>
  Number(site.net.room(id).sql.prepare('SELECT COUNT(*) AS n FROM sheet_cells').get()!.n);

const bytesOf = (site: ReturnType<typeof docsNu>, id: string): number =>
  nodeDocumentSql(site.net.room(id).sql).databaseSize;

/** The network at `ip` has written so much today that `left` rows remain. */
async function leave(site: ReturnType<typeof docsNu>, ip: string, left: number): Promise<string> {
  const request = new Request('https://docs.test', { headers: { 'CF-Connecting-IP': ip } });
  const payer = Payer.write(await guestPayer(site.net.env, request));
  await site.settle();
  const ledger = site.net.rows.of(payer);
  ledger.settle(payer, 0, PAYER_ROWS_PER_DAY.guest - left - ledger.usedToday());
  await site.net.rows.settled();
  return payer;
}

const write = (site: ReturnType<typeof docsNu>, who: Caller, id: string, body: unknown) =>
  site.call(who, 'POST', `/documents/${id}/sheets/${SHEET}/writes`, body);

describe('what one network writes in a day', () => {
  it('counts every row of a spreadsheet write', async () => {
    const site = docsNu();
    const who = await site.guest(IP);
    const { cells } = await planWithSheet(site, who, 'plan');
    const payer = await leave(site, IP, 500_000);
    const before = site.net.rows.used(payer);
    const held = bytesOf(site, 'plan');

    expect((await write(site, who, 'plan', cells(1_000, 1))).status).toBe(200);
    await site.settle();

    // Each cell, its tab once in the outbox, what the room holds more, and nothing of what was reserved before it ran.
    const rows = site.net.rows.used(payer) - before - rowsToKeep(bytesOf(site, 'plan') - held);
    expect(rows).toBeGreaterThanOrEqual(1_000);
    expect(rows).toBeLessThan(1_050);
  });

  it('refuses a write past the ceiling, whole, and says until when', async () => {
    const site = docsNu();
    const who = await site.guest(IP);
    const { cells } = await planWithSheet(site, who, 'plan');
    await leave(site, IP, 3_000);

    const refused = await write(site, who, 'plan', cells(1_000, 1));

    expect(refused.status).toBe(429);
    expect(refused.body.error).toBe('writes_paused');
    const until = Number(refused.headers.get(WRITES_PAUSED_UNTIL_HEADER));
    expect(new Date(until).toISOString()).toMatch(/T00:00:00.000Z$/);
    expect(until).toBeGreaterThan(Date.now());
    expect(Number(refused.headers.get('Retry-After'))).toBeGreaterThan(0);
    expect(cellsOf(site, 'plan')).toBe(0);
  });

  it('is one ceiling for twenty guest ids', async () => {
    const site = docsNu();
    const guests = await Promise.all(Array.from({ length: 20 }, () => site.guest(IP)));
    expect(new Set(guests.map((g) => g.headers['X-Owner-Id'])).size).toBe(20);
    const plans = await Promise.all(guests.map((who, i) => planWithSheet(site, who, `plan-${i}`)));
    // Room for a few writes of a thousand cells, each held at ten rows a cell before it runs and writing one.
    await leave(site, IP, 13_900);

    const statuses: number[] = [];
    for (const [i, who] of guests.entries())
      statuses.push((await write(site, who, `plan-${i}`, plans[i]!.cells(1_000, 1))).status);

    const stored = statuses.filter((status) => status === 200).length;
    expect(stored).toBeGreaterThanOrEqual(3);
    expect(stored).toBeLessThan(8);
    expect(statuses.slice(8).every((status) => status === 429)).toBe(true);
    // Another network has a ceiling of its own.
    const elsewhere = await site.guest('198.51.100.9');
    const { cells } = await planWithSheet(site, elsewhere, 'elsewhere');
    expect((await write(site, elsewhere, 'elsewhere', cells(1_000, 1))).status).toBe(200);
    // Twenty people make a document and a sheet each: seconds on a busy machine.
  }, 20_000);

  it('gives the last rows to one of two requests at the same moment', async () => {
    const site = docsNu();
    const who = await site.guest(IP);
    const [one, two] = [
      await planWithSheet(site, who, 'one'),
      await planWithSheet(site, who, 'two'),
    ];
    await leave(site, IP, 11_000);

    const answers = await Promise.all([
      write(site, who, 'one', one.cells(1_000, 1)),
      write(site, who, 'two', two.cells(1_000, 1)),
    ]);

    expect(answers.map((a) => a.status).sort()).toEqual([200, 429]);
    expect(cellsOf(site, 'one') + cellsOf(site, 'two')).toBe(1_000);
  });

  it('closes nobody else out for a body that only looks heavy', async () => {
    const site = docsNu();
    const text = '{'.repeat(580_000);
    for (let n = 0; n < 4; n++) {
      const who = await site.guest(`203.0.${n}.7`);
      expect((await site.call(who, 'POST', '/documents/none/tabs', { text })).status).toBe(404);
    }

    expect(site.net.rows.used(EVERYONE)).toBeLessThan(4 * 2_100);
    const newcomer = await site.guest('192.0.2.77');
    await planWithSheet(site, newcomer, 'fine');
  });

  it('refuses a body heavier than a whole day, and holds nothing for it', async () => {
    const site = docsNu();
    const who = await site.guest(IP);
    const objects = Array.from({ length: PAYER_ROWS_PER_DAY.guest / 5 }, () => ({}));

    expect((await site.call(who, 'POST', '/documents/none/tabs', { objects })).status).toBe(413);

    expect(site.net.rows.used(EVERYONE)).toBeLessThan(100);
  });

  it('weighs a copy by what it copies, not by its few bytes', async () => {
    const site = docsNu();
    const who = await site.guest(IP);
    const { cells } = await planWithSheet(site, who, 'plan');
    await write(site, who, 'plan', cells(1_000, 1));
    await leave(site, IP, 5_700);

    const copies = await Promise.all(
      Array.from({ length: 4 }, () => site.call(who, 'POST', '/documents/plan/copy', {})),
    );

    expect(copies.filter((copy) => copy.status < 300)).toHaveLength(1);
    expect(copies.filter((copy) => copy.body.error === 'writes_paused')).toHaveLength(3);
  });

  it('still opens, reads and deletes', async () => {
    const site = docsNu();
    const who = await site.guest(IP);
    const { cells } = await planWithSheet(site, who, 'plan');
    await write(site, who, 'plan', cells(10, 7));
    await leave(site, IP, 0);

    expect((await write(site, who, 'plan', cells(10, 8))).status).toBe(429);
    expect((await site.call(who, 'POST', '/documents', { id: 'n', name: 'N' })).status).toBe(429);
    expect((await site.call(who, 'GET', '/documents/plan')).status).toBe(200);
    expect((await site.call(who, 'GET', '/documents/plan/sheets')).status).toBe(200);
    expect((await site.call(who, 'POST', '/documents/plan/room-ticket')).status).toBe(200);
    expect((await site.call(who, 'DELETE', '/documents/plan')).status).toBeLessThan(300);
  });

  it('keeps nobody out of a room whose own day has not ended', async () => {
    const site = docsNu();
    await planWithSheet(site, await site.guest(IP), 'plan');
    const ticket = await createWsTicket(site.net.env, 'plan', {
      ...{ role: 'edit', tabScope: null, shareCode: null, account: true, personTag: 'p' },
      ...{ workbenchPairing: null, adderKey: null, owner: false, payer: 'account:a' },
    });
    await leave(site, IP, -PAYER_GRACE_ROWS);
    // Node makes no socket: a room that is asked and cannot answer says that he was let in.
    site.net.offline.add('plan.fetch');
    const join = async () =>
      (
        await site.call(
          { ip: IP, headers: { Upgrade: 'websocket' } },
          'GET',
          `/documents/plan/ws?t=${ticket}`,
        )
      ).status;

    expect(await join()).toBe(500);
    expect(await join()).toBe(403);
    expect(site.net.rows.used(Payer.write(Payer.house))).toBeGreaterThan(0);
  });

  it('is far above the largest sheet a person imports', async () => {
    const site = docsNu();
    const who = await site.guest(IP);
    const { cells } = await planWithSheet(site, who, 'plan');
    const part = (n: number) => write(site, who, 'plan', cells(SHEET_WRITE_CELLS_MAX, n));
    await site.settle();
    const [payer] = site.net.rows.payers();
    const before = site.net.rows.used(payer!);

    // Its first part and its last, with the rows of those between them counted as written.
    expect((await part(1)).status).toBe(200);
    await site.settle();
    const each = site.net.rows.used(payer!) - before;
    const parts = SHEET_CELLS_MAX / SHEET_WRITE_CELLS_MAX;
    site.net.rows.of(payer!).settle(payer!, 0, each * (parts - 2));
    await site.net.rows.settled();
    expect((await part(2)).status).toBe(200);

    expect(cellsOf(site, 'plan')).toBe(SHEET_WRITE_CELLS_MAX);
    // Cloudflare counts the index entries too: at most twice this.
    expect(each * parts * 2).toBeLessThan(PAYER_ROWS_PER_DAY.guest / 4);
  });
});

describe('what one open document keeps', () => {
  it('is paid for by its size, and an update that does not fit in the day is refused', async () => {
    const site = docsNu();
    const who = await site.guest(IP);
    const tabs = [{ id: 't', name: 'T', orderIndex: 0, kind: 'text-document', elements: [] }];
    await site.call(who, 'POST', '/documents', { id: 'text', name: 'Text', tabs });
    const [first, second] = typing('a'.repeat(400_000), 'b'.repeat(400_000));
    const cost = rowsToKeep(400_000);
    const payer = await leave(site, IP, 2 * cost + ROOM_HOLDS_ROWS - 100);
    const send = (update: Uint8Array) =>
      site.call(who, 'POST', '/documents/text/text-documents/t/updates', update);
    const before = site.net.rows.used(payer);

    expect((await send(first!)).status).toBe(204);
    await site.settle();
    // But for a page or two the room held before and has paid for.
    expect(site.net.rows.used(payer) - before).toBeGreaterThan(cost - 25);
    expect(site.net.rows.used(payer) - before).toBeLessThan(cost + 50);

    await leave(site, IP, cost - 1);
    const refused = await send(second!);
    expect(refused.status).toBe(429);
    expect(Number(refused.headers.get(WRITES_PAUSED_UNTIL_HEADER))).toBeGreaterThan(Date.now());
    const stored = 'SELECT COUNT(*) AS n FROM text_document_updates';
    expect(Number(site.net.room('text').sql.prepare(stored).get()!.n)).toBe(1);
  });

  it('costs no more to begin with than the few rows a new document writes', async () => {
    const site = docsNu();
    const who = await site.guest(IP);
    const payer = await leave(site, IP, 500_000);
    const before = site.net.rows.used(payer);
    const tabs = [{ id: 't', name: 'T', orderIndex: 0, kind: 'text-document', elements: [] }];
    await site.call(who, 'POST', '/documents', { id: 'text', name: 'Text', tabs });
    await site.settle();
    expect(site.net.rows.used(payer) - before).toBeLessThan(100);
  });
});

describe('what one open document writes', () => {
  /** A guest in the room of a text document, as the upgrade admits him. */
  async function seated(site: ReturnType<typeof docsNu>) {
    const who = await site.guest(IP);
    const tabs = [{ id: 't', name: 'T', orderIndex: 0, kind: 'text-document', elements: [] }];
    await site.call(who, 'POST', '/documents', { id: 'text', name: 'Text', tabs });
    const payer = await leave(site, IP, 500_000);
    const { room, sql } = site.net.room('text');
    let attachment: unknown = null;
    let typed = 0;
    const heard: Record<string, unknown>[] = [];
    const ws = {
      send: (frame: string) => void heard.push(JSON.parse(frame) as Record<string, unknown>),
      close: () => {},
      serializeAttachment: (value: unknown) => void (attachment = structuredClone(value)),
      // Let in for good: these tests move the clock by a day, and are not about admissions.
      deserializeAttachment: () => attachment && { ...attachment, until: Infinity },
    } as unknown as WebSocket;
    const none = null;
    room.acceptSession(
      ws,
      'edit',
      true,
      none,
      none,
      false,
      none,
      none,
      none,
      'k',
      'text',
      false,
      payer,
    );
    const say = (frame: unknown) => room.webSocketMessage(ws, JSON.stringify(frame));
    say({ kind: 'hello', participant: { id: 'me', name: 'Me', color: '#123456' } });
    await site.settle();
    const stored = () =>
      Number(sql.prepare('SELECT COUNT(*) AS n FROM text_document_updates').get()!.n);
    return {
      payer,
      heard,
      stored,
      room,
      type: async (times: number) => {
        const texts = Array.from({ length: times }, (_, i) => `${typed++} ${i}`);
        for (const update of typing(...texts))
          say({
            kind: 'op',
            op: { kind: 'text-document', tabId: 't', update: base64OfBytes(update) },
          });
        await vi.waitFor(async () => {
          await new Promise((resolve) => setTimeout(resolve, 0));
          await room.settledWrites();
        });
      },
    };
  }

  it('counts its frames to whoever sent them', async () => {
    const site = docsNu();
    const { payer, type } = await seated(site);
    const before = site.net.rows.used(payer);

    await type(20);
    await site.settle();

    // One row of the log, the last edit and the settings of the room, whatever the number of frames.
    expect(site.net.rows.used(payer) - before).toBeGreaterThanOrEqual(3);
  });

  it('stores nothing past the ceiling, says until when, and goes on after', async () => {
    const site = docsNu();
    const { type, heard, stored, room } = await seated(site);
    await type(1);
    await site.settle();
    const kept = stored();
    await leave(site, IP, 0);
    // The first frame finds nothing held and asks; the ones after it are answered.
    await type(1);
    const afterAsking = stored();
    expect(afterAsking - kept).toBeLessThanOrEqual(1);

    await type(50);

    expect(stored()).toBe(afterAsking);
    const told = heard.find((frame) => frame.kind === 'writes-paused');
    expect(Number(told?.until)).toBeGreaterThan(Date.now());
    vi.spyOn(Date, 'now').mockReturnValue(Number(told!.until) + 1);
    await type(1);
    expect(stored()).toBe(afterAsking + 1);
    await room.rows.settle();
  });
});
