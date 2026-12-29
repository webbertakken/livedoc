import { describe, expect, it, vi } from 'vitest';
import worker from '../index';
import { fakeD1 } from '../test-d1';
import { loseAnswers } from '../test-lost-answers';
import { sqliteD1 } from '../test-sqlite-d1';
import { consumeWsTicket, createWsTicket } from './ws-tickets';

const EDIT = {
  role: 'edit',
  tabScope: null,
  shareCode: null,
  account: false,
  personTag: null,
  workbenchPairing: null,
  adderKey: null,
  owner: false,
} as const;
const VIEW = {
  role: 'view',
  tabScope: null,
  shareCode: null,
  account: false,
  personTag: null,
  workbenchPairing: null,
  adderKey: null,
  owner: false,
} as const;

// A ws ticket is the only thing standing between "passed the REST access
// gates for this document" and an open realtime socket: the upgrade can't
// carry a Bearer token or a guest signature, so possession of a ticket IS the
// authorisation. Three properties carry that weight — single use, document
// scope, and a short life — and each is one SQL predicate away from being
// silently lost.

describe('createWsTicket (docs/specs/007-editor/live-app.md room auth)', () => {
  it('writes the document, the resolved admission and an expiry a minute out', async () => {
    const db = fakeD1();
    const ticket = await createWsTicket(db.env, 'diag-1', EDIT, 1_000_000);
    const insert = db.one('INSERT INTO ws_tickets');
    expect(insert.bindings).toEqual([
      ticket,
      'diag-1',
      'edit',
      1_060_000,
      null,
      null,
      0,
      null,
      null,
      null,
      0,
      null,
      null,
    ]);
  });

  // docs/specs/013-workspace/tab-scoped-share-links.md: the ticket carries the scope and the admitting code
  // from the mint to the upgrade.
  it('writes a tab scope and the code that granted it', async () => {
    const db = fakeD1();
    await createWsTicket(db.env, 'diag-1', {
      role: 'view',
      tabScope: 't2',
      shareCode: 'CODE2345',
      account: false,
      personTag: null,
      workbenchPairing: null,
      adderKey: null,
      owner: false,
    });
    expect(db.one('INSERT INTO ws_tickets').bindings.slice(4)).toEqual([
      't2',
      'CODE2345',
      0,
      null,
      null,
      null,
      0,
      null,
      null,
    ]);
  });

  // docs/specs/024-agents/agent-changesets.md "Held elements": an account's ticket carries its
  // person tag to the room.
  it('writes the person tag of the account that minted it', async () => {
    const db = fakeD1();
    await createWsTicket(db.env, 'diag-1', { ...EDIT, account: true, personTag: 'tag1' });
    expect(db.one('INSERT INTO ws_tickets').sql).toContain('person_tag');
    expect(db.one('INSERT INTO ws_tickets').bindings.slice(6)).toEqual([
      1,
      'tag1',
      null,
      null,
      0,
      null,
      null,
    ]);
  });

  // docs/specs/013-workspace/workbench-embeds.md: a workbench session's ticket carries its pairing to the room.
  it('writes and returns the workbench pairing', async () => {
    const db = fakeD1();
    await createWsTicket(db.env, 'diag-1', { ...EDIT, account: true, workbenchPairing: 'pair-1' });
    expect(db.one('INSERT INTO ws_tickets').bindings.at(-5)).toBe('pair-1');
    const read = fakeD1(() => ({ first: { role: 'edit', workbench_pairing: 'pair-1' } }));
    expect((await consumeWsTicket(read.env, 't', 'diag-1', 5))?.workbenchPairing).toBe('pair-1');
  });

  // docs/specs/012-collaboration/facilitator.md "Who may take it": the owner bit rides the ticket to the room,
  // the only way an editor that joins by ticket is seated as the owner.
  it('writes and returns the owner bit', async () => {
    const db = fakeD1();
    await createWsTicket(db.env, 'diag-1', { ...EDIT, owner: true });
    expect(db.one('INSERT INTO ws_tickets').sql).toContain('owner');
    expect(db.one('INSERT INTO ws_tickets').bindings.at(-3)).toBe(1);
    const read = fakeD1(() => ({ first: { role: 'edit', owner: 1 } }));
    expect((await consumeWsTicket(read.env, 't', 'diag-1', 5))?.owner).toBe(true);
    const other = fakeD1(() => ({ first: { role: 'edit', owner: 0 } }));
    expect((await consumeWsTicket(other.env, 't', 'diag-1', 5))?.owner).toBe(false);
  });

  // docs/specs/016-platform/written-rows.md "Who pays": the room charges the session's changes to whoever minted.
  it('writes and returns who pays', async () => {
    const db = fakeD1();
    await createWsTicket(db.env, 'diag-1', { ...EDIT, payer: 'account:abc' });
    expect(db.one('INSERT INTO ws_tickets').bindings.at(-2)).toBe('account:abc');
    const read = fakeD1(() => ({ first: { role: 'edit', payer: 'account:abc' } }));
    expect((await consumeWsTicket(read.env, 't', 'diag-1', 5))?.payer).toBe('account:abc');
  });

  it('mints an unguessable ticket, never a value the caller supplied', async () => {
    const db = fakeD1();
    const first = await createWsTicket(db.env, 'diag-1', VIEW);
    const second = await createWsTicket(db.env, 'diag-1', VIEW);
    expect(first).not.toBe(second);
    expect(first).toMatch(/^[0-9a-f-]{36}$/);
  });

  // docs/specs/016-platform/written-rows.md "Who pays": whoever mints next would pay for everybody's old ones.
  it('writes its own row and nothing else', async () => {
    const db = fakeD1();
    await createWsTicket(db.env, 'diag-1', EDIT, 1_000_000);
    expect(db.calls).toHaveLength(1);
  });
});

describe('consumeWsTicket (docs/specs/007-editor/live-app.md room auth)', () => {
  it('returns the admission the ticket was minted with', async () => {
    const db = fakeD1(() => ({
      first: {
        role: 'view',
        tab_scope: 't2',
        share_code: 'CODE2345',
        account: 1,
        person_tag: 'tag1',
      },
    }));
    expect(await consumeWsTicket(db.env, 'tkt', 'diag-1', 5)).toEqual({
      role: 'view',
      tabScope: 't2',
      shareCode: 'CODE2345',
      account: true,
      personTag: 'tag1',
      workbenchPairing: null,
      adderKey: null,
      owner: false,
      payer: null,
      endsAt: null,
    });
  });

  it('reads an unscoped ticket as every tab', async () => {
    const db = fakeD1(() => ({ first: { role: 'edit' } }));
    expect(await consumeWsTicket(db.env, 'tkt', 'diag-1', 5)).toEqual({
      role: 'edit',
      tabScope: null,
      shareCode: null,
      account: false,
      personTag: null,
      workbenchPairing: null,
      adderKey: null,
      owner: false,
      payer: null,
      endsAt: null,
    });
  });

  it('deletes as it reads, so a replay matches no row', async () => {
    // The single-use guarantee is the DELETE ... RETURNING, not a later
    // cleanup: a SELECT here would make every ticket reusable until expiry.
    const db = fakeD1(() => ({ first: { role: 'view' } }));
    await consumeWsTicket(db.env, 'tkt', 'diag-1', 5);
    const stmt = db.one('ws_tickets');
    expect(stmt.sql).toContain('DELETE FROM ws_tickets');
    expect(stmt.sql).toContain('RETURNING role, tab_scope, share_code');
  });

  it('scopes the consume to the document and to unexpired rows', async () => {
    const db = fakeD1(() => ({ first: { role: 'edit' } }));
    await consumeWsTicket(db.env, 'tkt', 'diag-1', 5);
    const stmt = db.one('ws_tickets');
    expect(stmt.bindings).toEqual(['tkt', 'diag-1', 5]);
    expect(stmt.sql).toContain('document_id = ?');
    expect(stmt.sql).toContain('expires_at > ?');
  });

  it('answers null for a ticket that matched nothing', async () => {
    const db = fakeD1(() => ({ first: null }));
    expect(await consumeWsTicket(db.env, 'tkt', 'diag-1')).toBeNull();
  });

  it('refuses a role the schema does not recognise', async () => {
    // Defence in depth against a widened column: an unknown role must not be
    // handed to the room as if it were 'edit'.
    const db = fakeD1(() => ({ first: { role: 'admin' } }));
    expect(await consumeWsTicket(db.env, 'tkt', 'diag-1')).toBeNull();
  });
});

// docs/specs/015-api/api.md "A write that is the same twice asks once more".
describe('a ticket whose answer was lost', () => {
  it('is minted once, and admits', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { env, sql } = sqliteD1({});
    const { asked } = loseAnswers(env, /INSERT INTO ws_tickets/);

    const ticket = await createWsTicket(env, 'diag-1', EDIT);

    expect(asked).toHaveLength(2);
    expect(sql.prepare('SELECT ticket FROM ws_tickets').all()).toEqual([{ ticket }]);
    expect(await consumeWsTicket(env, ticket, 'diag-1')).toMatchObject({ role: 'edit' });
  });

  it('is never spent twice: a spent ticket whose answer was lost fails', async () => {
    const { env } = sqliteD1({});
    const ticket = await createWsTicket(env, 'diag-1', EDIT);
    const { asked } = loseAnswers(env, /DELETE FROM ws_tickets/);
    await expect(consumeWsTicket(env, ticket, 'diag-1')).rejects.toThrow('connection lost');
    expect(asked).toHaveLength(1);
  });
});

describe('a ticket nobody used', () => {
  it('is gone a minute after it ends', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const { env, sql } = sqliteD1({});
    const now = Date.now();
    await createWsTicket(env, 'diag-1', EDIT, now - 60_000);
    const live = await createWsTicket(env, 'diag-1', EDIT, now);

    const work: Promise<unknown>[] = [];
    const ctx = { waitUntil: (job: Promise<unknown>) => void work.push(job) };
    await worker.scheduled(
      { cron: '* * * * *', scheduledTime: now, noRetry() {} },
      env,
      ctx as unknown as ExecutionContext,
    );
    await Promise.all(work);

    expect(sql.prepare('SELECT ticket FROM ws_tickets').all()).toEqual([{ ticket: live }]);
  });
});
