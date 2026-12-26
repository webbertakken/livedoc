import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteAccount, migrateOwnerId } from '../db';
import { handleDocuments } from '../routes/documents';
import { handleTeams } from '../routes/teams';
import { makeTestRouteContext } from '../routes/test-route-context';
import {
  NETWORK_T0 as T0,
  ownerIdentity,
  roomNetwork,
  tabSeed,
  type RoomNetwork,
} from '../test-room-network';
import type { DocumentEnv } from '../types';
import { FLUSH_IDLE_MS, FLUSH_RETRY_MS } from './room-content';
import type { ShareMessage } from './tab-shares';

// "One owner" (docs/specs/006-document/tab-document-many-to-many.md): a shared tab stays in step only between
// documents of one owner. P is Ann's private document; B and B2 are hers in the team's library, where Ben is the
// admin; all three hold the tab `t`.

const ANN = 'user_ann';
const BEN = 'user_ben';
const IDS = ['P', 'B', 'B2'];

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T0);
  for (const level of ['info', 'log', 'debug'] as const) {
    vi.spyOn(console, level).mockImplementation(() => {});
  }
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const call = (net: RoomNetwork, id: string, who: string, method: string, path = '', body = {}) =>
  net.room(id).room.route(
    id,
    new Request(`https://api.test/api/documents/${id}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      ...(method === 'GET' ? {} : { body: JSON.stringify(body) }),
    }),
    who.startsWith('user_')
      ? { ...ownerIdentity(who), sessionAccountId: who, verifiedAccountId: who }
      : ownerIdentity(who),
  );
const rename = (net: RoomNetwork, id: string, who: string, name: string) =>
  call(net, id, who, 'PUT', '/tabs/t/name', { name });
const link = (net: RoomNetwork, target: string, from: string, who: string) =>
  call(net, target, who, 'POST', '/tabs/t/link', { from });

async function network(owner = ANN): Promise<RoomNetwork> {
  const net = roomNetwork(IDS);
  const { sql } = net.d1;
  sql.prepare('UPDATE documents SET owner_id = ?').run(owner);
  if (owner === ANN) {
    sql.exec("INSERT INTO teams (id, name, created_at, updated_at) VALUES ('team', 'Team', 1, 1)");
    for (const [who, role] of [
      [BEN, 'admin'],
      [ANN, 'member'],
    ]) {
      sql
        .prepare(
          `INSERT INTO team_members (id, team_id, user_id, role, status, created_at, updated_at)
           VALUES (?, 'team', ?, ?, 'joined', 1, 1)`,
        )
        .run(`row-${who}`, who!, role!);
    }
    sql.exec("UPDATE documents SET team_id = 'team' WHERE id <> 'P'");
  }
  await net.room('P').room.create('P', { ...tabSeed([{ id: 't', name: 'Planning' }]), owner });
  for (const id of ['B', 'B2']) {
    await net.room(id).room.create(id, { ...tabSeed([{ id: `own-${id}` }]), owner });
    expect((await link(net, id, 'P', owner)).status).toBe(200);
  }
  await settle(net, T0 + FLUSH_IDLE_MS);
  return net;
}

// Every room's alarm that is due, until none is.
async function settle(net: RoomNetwork, at: number) {
  vi.setSystemTime(at);
  for (let round = 0; round < 5; round++) {
    for (const id of IDS) {
      const due = net.room(id).alarms();
      if (due !== null && due <= at) await net.room(id).room.alarm();
    }
  }
}

const nameIn = (net: RoomNetwork, id: string) =>
  (net.room(id).sql.prepare("SELECT name FROM tabs WHERE id = 't'").get() as { name: string }).name;
const holders = (net: RoomNetwork, id: string) =>
  (
    net.room(id).sql.prepare('SELECT document_id FROM tab_shares ORDER BY document_id').all() as {
      document_id: string;
    }[]
  ).map((r) => r.document_id);
const owed = (net: RoomNetwork, id: string) =>
  net.room(id).sql.prepare('SELECT COUNT(*) AS n FROM share_outbox').get()!.n;
const giveTo = (net: RoomNetwork, id: string, owner: string) =>
  net.d1.sql.prepare('UPDATE documents SET owner_id = ? WHERE id = ?').run(owner, id);

// A worker route, with everything it left to finish after its answer.
async function worker(
  net: RoomNetwork,
  handle: typeof handleTeams | typeof handleDocuments,
  who: string,
  method: string,
  path: string,
  body?: unknown,
) {
  const pending: Promise<unknown>[] = [];
  const context = makeTestRouteContext(method, path, {
    owner: who,
    sessionAccountId: who,
    ...(body === undefined ? {} : { body }),
    waitUntil: (p: Promise<unknown>) => void pending.push(p),
  });
  const res = await handle({ ...context, env: net.env as DocumentEnv });
  return { status: res!.status, finish: () => Promise.all(pending) };
}
const leaveTeam = (net: RoomNetwork, who: string) =>
  worker(net, handleTeams, who, 'DELETE', `/api/teams/team/members/row-${ANN}`);
const takeOut = (net: RoomNetwork, id: string) =>
  worker(net, handleDocuments, BEN, 'PUT', `/api/documents/${id}/folder`, {
    folderId: null,
    teamId: null,
  });

const T1 = T0 + 60_000;
const QUIET = T1 + FLUSH_IDLE_MS;

describe('a document that changed owner', () => {
  it('gets nothing written in the private document it shared a tab with, and gives nothing back', async () => {
    const net = await network();
    giveTo(net, 'B', BEN);
    vi.setSystemTime(T1);
    await rename(net, 'P', ANN, 'Private words');
    await settle(net, QUIET);
    expect(nameIn(net, 'B')).toBe('Planning');
    expect(nameIn(net, 'B2')).toBe('Private words');

    vi.setSystemTime(QUIET + 1_000);
    await rename(net, 'B', BEN, 'Words of Ben');
    await settle(net, QUIET + 1_000 + FLUSH_IDLE_MS);
    expect(nameIn(net, 'P')).toBe('Private words');
    expect(holders(net, 'P')).toEqual(['B2']);
    expect(holders(net, 'B')).toEqual([]);
    expect(holders(net, 'B2')).toEqual(['P']);
  });

  it('gets no send that waited from before the change', async () => {
    const net = await network();
    vi.setSystemTime(T1);
    await rename(net, 'P', ANN, 'Written before');
    expect(owed(net, 'P')).toBe(2);
    giveTo(net, 'B', BEN);
    await settle(net, QUIET);
    expect(nameIn(net, 'B')).toBe('Planning');
    expect(nameIn(net, 'B2')).toBe('Written before');
    expect(owed(net, 'P')).toBe(0);
  });

  it('refuses a body that is already on its way when the owner changes', async () => {
    const net = await network();
    const data = net.room('B').sql.prepare("SELECT data FROM tabs WHERE id = 't'").get()!
      .data as string;
    const body = (name: string): ShareMessage => ({
      kind: 'body',
      tabId: 't',
      name,
      data,
      updatedAt: T1,
      members: ['P', 'B', 'B2'],
    });
    giveTo(net, 'B', BEN);
    expect(await net.room('B').room.receiveShares('B', 'P', [body('Private words')])).toEqual([
      'gone',
    ]);
    expect(nameIn(net, 'B')).toBe('Planning');
    expect(holders(net, 'B')).toEqual(['B2']);
    // Between two documents of one owner the same body lands.
    expect(await net.room('B2').room.receiveShares('B2', 'P', [body('Both hers')])).toEqual(['ok']);
    expect(nameIn(net, 'B2')).toBe('Both hers');
  });

  it('is learnt from no join, and told of none', async () => {
    const net = await network();
    giveTo(net, 'B', BEN);
    const join = { kind: 'join', tabId: 't', member: 'B' } as const;
    await net.room('B2').room.receiveShares('B2', 'P', [{ kind: 'leave', tabId: 't' }]);
    net.room('B2').sql.exec('DELETE FROM tab_shares');
    expect(await net.room('B2').room.receiveShares('B2', 'P', [join])).toEqual(['ok']);
    expect(holders(net, 'B2')).toEqual(['P']);
  });

  it('is no holder a document joining later hears of', async () => {
    const net = await network();
    giveTo(net, 'B', BEN);
    expect((await net.room('P').room.sharedTabCopy('P', 't'))!.members).toEqual(['P', 'B2']);
  });

  it('is parted from, and its owner told, when it changes hands while a send is on its way', async () => {
    const net = await network();
    vi.setSystemTime(T1);
    await rename(net, 'P', ANN, 'Private words');
    // P has read the owners and is sending; B asks for them after they changed.
    const taken = net.room('B').room.receiveShares.bind(net.room('B').room);
    vi.spyOn(net.room('B').room, 'receiveShares').mockImplementation(async (...args) => {
      giveTo(net, 'B', BEN);
      return taken(...args);
    });
    await settle(net, QUIET);
    expect(nameIn(net, 'B')).toBe('Planning');
    expect(holders(net, 'P')).toEqual(['B2']);
    expect(
      net.d1.sql
        .prepare(
          "SELECT source_id AS id FROM timeline_events WHERE event_type = 'shared_tab_parted' ORDER BY id",
        )
        .all()
        .map((r) => r.id),
    ).toContain('P');
  });

  it('sends nothing while the owners cannot be read, and tries again', async () => {
    const net = await network();
    vi.setSystemTime(T1);
    await rename(net, 'P', ANN, 'Later');
    giveTo(net, 'B', BEN);
    net.d1.sql.exec('ALTER TABLE documents RENAME TO documents_away');
    await settle(net, QUIET);
    expect(net.calls.filter(([, method]) => method === 'receiveShares')).toEqual([]);
    expect(warn).toHaveBeenCalledWith(
      '[tab-shares] send failed id=P to=* kind=read',
      expect.any(Error),
    );
    net.d1.sql.exec('ALTER TABLE documents_away RENAME TO documents');
    await settle(net, QUIET + FLUSH_RETRY_MS);
    expect([nameIn(net, 'B'), nameIn(net, 'B2')]).toEqual(['Planning', 'Later']);
  });
});

describe('every way a document changes owner', () => {
  // What parts P from B without anybody writing: a pair left listed would take up again if one person came to own
  // both once more, the later write replacing the other's.
  async function expectParted(net: RoomNetwork, ids: string[]) {
    await settle(net, QUIET);
    for (const id of ids) expect(holders(net, 'P')).not.toContain(id);
    for (const id of ids) expect(holders(net, id)).not.toContain('P');
    vi.setSystemTime(QUIET + 1_000);
    await rename(net, 'P', ANN, 'Private words');
    await settle(net, QUIET + 1_000 + FLUSH_IDLE_MS);
    for (const id of ids) expect(nameIn(net, id)).toBe('Planning');
  }

  it.each([
    ['its owner leaves the team', ANN],
    ['its owner is taken out of the team', BEN],
  ])('%s', async (_name, who) => {
    const net = await network();
    vi.setSystemTime(T1);
    const { status, finish } = await leaveTeam(net, who);
    expect(status).toBe(204);
    await finish();
    await expectParted(net, ['B', 'B2']);
    // Both went to Ben, so they stay in step with each other.
    expect([holders(net, 'B'), holders(net, 'B2')]).toEqual([['B2'], ['B']]);
    await rename(net, 'B', BEN, 'Words of Ben');
    await settle(net, QUIET + 60_000);
    expect(nameIn(net, 'B2')).toBe('Words of Ben');
    expect(nameIn(net, 'P')).toBe('Private words');
  });

  it('a member takes it out into his own library', async () => {
    const net = await network();
    vi.setSystemTime(T1);
    const { status, finish } = await takeOut(net, 'B');
    expect(status).toBe(204);
    await finish();
    await expectParted(net, ['B']);
    expect(holders(net, 'P')).toEqual(['B2']);
  });

  it('a member moves it into a team its owner is not in', async () => {
    const net = await network();
    net.d1.sql.exec(
      `INSERT INTO teams (id, name, created_at, updated_at) VALUES ('other', 'Other', 1, 1);
       INSERT INTO team_members (id, team_id, user_id, role, status, created_at, updated_at)
       VALUES ('ben-other', 'other', '${BEN}', 'admin', 'joined', 1, 1)`,
    );
    vi.setSystemTime(T1);
    const { status, finish } = await worker(
      net,
      handleDocuments,
      BEN,
      'PUT',
      '/api/documents/B/folder',
      { folderId: null, teamId: 'other' },
    );
    expect(status).toBe(204);
    await finish();
    await expectParted(net, ['B']);
  });

  it('its owner deletes the account while others are in the team', async () => {
    const net = await network();
    // B2 is in another team, whose work goes to Cas: her two team documents end up with two owners.
    net.d1.sql.exec(
      `INSERT INTO teams (id, name, created_at, updated_at) VALUES ('other', 'Other', 1, 1);
       INSERT INTO team_members (id, team_id, user_id, role, status, created_at, updated_at)
       VALUES ('cas-other', 'other', 'user_cas', 'admin', 'joined', 1, 1),
              ('ann-other', 'other', '${ANN}', 'member', 'joined', 1, 1);
       UPDATE documents SET team_id = 'other' WHERE id = 'B2'`,
    );
    vi.setSystemTime(T1);
    await deleteAccount(net.env, ANN);
    await settle(net, QUIET);
    expect([holders(net, 'B'), holders(net, 'B2')]).toEqual([[], []]);
    vi.setSystemTime(QUIET + 1_000);
    await rename(net, 'B', BEN, 'Words of Ben');
    await settle(net, QUIET + 1_000 + FLUSH_IDLE_MS);
    expect(nameIn(net, 'B2')).toBe('Planning');
  });

  it('does not part them when nothing but the place changes', async () => {
    const net = await network();
    vi.setSystemTime(T1);
    const { status, finish } = await worker(
      net,
      handleDocuments,
      ANN,
      'PUT',
      '/api/documents/B/folder',
      { folderId: null, teamId: null },
    );
    expect(status).toBe(204);
    await finish();
    await settle(net, QUIET);
    expect(holders(net, 'P')).toEqual(['B', 'B2']);
  });

  it('a rename that read the document before the change does not hand it back', async () => {
    const net = await network();
    const before = net.env.DB.prepare.bind(net.env.DB);
    // The owner changes between the rename's read of the document and its write.
    vi.spyOn(net.env.DB, 'prepare').mockImplementation((query: string) => {
      if (query.includes('INSERT INTO documents')) giveTo(net, 'B', BEN);
      return before(query);
    });
    expect((await call(net, 'B', ANN, 'PUT', '', { name: 'Renamed' })).status).toBeLessThan(300);
    expect(net.d1.sql.prepare("SELECT owner_id, name FROM documents WHERE id = 'B'").get()).toEqual(
      { owner_id: BEN, name: 'Renamed' },
    );
  });
});

describe('a guest who signs in', () => {
  it('keeps the tabs in step: both documents change owner together, a send waiting or not', async () => {
    const net = await network('guest-1');
    vi.setSystemTime(T1);
    await rename(net, 'P', 'guest-1', 'As a guest');
    expect(owed(net, 'P')).toBe(2);
    await migrateOwnerId(net.env, 'guest-1', ANN);
    await settle(net, QUIET);
    expect([nameIn(net, 'B'), nameIn(net, 'B2')]).toEqual(['As a guest', 'As a guest']);

    vi.setSystemTime(QUIET + 1_000);
    await rename(net, 'B', ANN, 'Signed in');
    await settle(net, QUIET + 1_000 + FLUSH_IDLE_MS);
    expect([nameIn(net, 'P'), nameIn(net, 'B2')]).toEqual(['Signed in', 'Signed in']);
    expect(holders(net, 'P')).toEqual(['B', 'B2']);
  });
});

describe('the people of a tab that parted', () => {
  const told = (net: RoomNetwork) =>
    net.d1.sql
      .prepare(
        `SELECT s.scope_type AS type, s.scope_id AS who, e.source_id AS document, e.description AS line
           FROM timeline_events e JOIN timeline_event_scopes s ON s.event_id = e.id
          WHERE e.event_type = 'shared_tab_parted' ORDER BY e.source_id`,
      )
      .all() as { type: string; who: string; document: string; line: string }[];

  it('each hear it once, about their own document, and not of the other', async () => {
    const net = await network();
    net.d1.sql.exec("UPDATE documents SET name = 'Secret plan' WHERE id = 'P'");
    vi.setSystemTime(T1);
    const { finish } = await takeOut(net, 'B');
    await finish();
    await settle(net, QUIET);
    vi.setSystemTime(QUIET + 1_000);
    await rename(net, 'P', ANN, 'Later');
    await settle(net, QUIET + 1_000 + FLUSH_IDLE_MS);

    const rows = told(net);
    expect(rows.map(({ type, who, document }) => [type, who, document])).toEqual([
      ['user', BEN, 'B'],
      ['user', ANN, 'B2'],
      ['user', ANN, 'P'],
    ]);
    expect(rows[0]!.line).toBe(
      '"Planning" is no longer kept in step with a document that somebody else owns. This document keeps the tab as it is.',
    );
  });

  it('hear nothing when the owner takes the tab out of one', async () => {
    const net = await network();
    vi.setSystemTime(T1);
    await call(net, 'B', ANN, 'DELETE', '/tabs/t');
    await settle(net, QUIET);
    expect(holders(net, 'P')).toEqual(['B2']);
    expect(told(net)).toEqual([]);
  });
});
