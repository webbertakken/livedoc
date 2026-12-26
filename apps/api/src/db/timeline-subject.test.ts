import { beforeEach, describe, expect, it, vi } from 'vitest';
import { applyMigration, sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import { recordActionAssigned } from '../timeline/document-events';
import { recordMemberRemoved, recordRoleChanged } from '../timeline/team-events';
import { deleteAccount } from './account';

// What the team's Timeline says of a person whose account is gone (docs/specs/013-workspace/timeline.md §3.5): the
// events they did are deleted with them, and those somebody else did to them stay, about nobody.

const ADMIN = 'acct_ann';
const GONE = 'acct_johanna';
const STAYS = 'acct_piet';
const NAMES: Record<string, string> = { [GONE]: 'Johanna Voorbeeld', [STAYS]: 'Piet' };
const TEAM = { id: 'team-1', name: 'Platform' };
const DOCUMENT = { id: 'doc-1', name: 'Plans', ownerId: ADMIN, teamId: TEAM.id };

const AUDIENCE = [{ scopeType: 'team', scopeId: TEAM.id }] as const;

function seedPeople(db: SqliteD1): void {
  db.sql.exec(`
    INSERT INTO teams (id, name, created_at, updated_at) VALUES ('${TEAM.id}', '${TEAM.name}', 1, 1);
    INSERT INTO team_members (id, team_id, user_id, role, status, created_at, updated_at)
      VALUES ('m1', '${TEAM.id}', '${ADMIN}', 'admin', 'joined', 1, 1);
    INSERT INTO documents (id, owner_id, team_id, name, shareable, saved_at, created_at)
      VALUES ('${DOCUMENT.id}', '${ADMIN}', '${TEAM.id}', 'Plans', 0, 1, 1);`);
}

async function recordAbout(db: SqliteD1, userId: string): Promise<void> {
  const member = { userId, name: NAMES[userId]! };
  await recordMemberRemoved(db.env, TEAM, member, ADMIN, [...AUDIENCE]);
  await recordRoleChanged(db.env, TEAM, member, 'member', 'admin', ADMIN);
  const action = { id: crypto.randomUUID(), name: 'Roadmap', assigneeId: userId };
  await recordActionAssigned(
    db.env,
    DOCUMENT,
    { ...action, assigneeName: member.name },
    ADMIN,
    'person',
  );
}

type Row = { event_type: string; source_id: string; description: string; snapshot: string };
const events = (db: SqliteD1) =>
  db.sql.prepare('SELECT * FROM timeline_events ORDER BY event_type').all() as unknown as Row[];
const mentions = (db: SqliteD1, userId: string) =>
  events(db).filter((e) =>
    [userId, NAMES[userId]!].some((said) => JSON.stringify(e).includes(said)),
  );

beforeEach(() => {
  for (const level of ['info', 'warn', 'error', 'log'] as const)
    vi.spyOn(console, level).mockImplementation(() => undefined);
});

describe("a deleted account in the team's Timeline", () => {
  it('leaves the events about it, naming nobody', async () => {
    const db = sqliteD1();
    seedPeople(db);
    await recordAbout(db, GONE);
    expect(mentions(db, GONE)).toHaveLength(3);

    await deleteAccount(db.env, GONE);

    expect(mentions(db, GONE)).toEqual([]);
    expect(events(db).map((e) => [e.event_type, e.description])).toEqual([
      ['action_assigned', 'Roadmap'],
      ['team_member_removed', 'Someone · Platform'],
      ['team_role_changed', 'A member: Member → Admin'],
    ]);
  });

  it('reads as the recorders write somebody they know no name of', async () => {
    const db = sqliteD1();
    seedPeople(db);
    await recordAbout(db, GONE);
    await deleteAccount(db.env, GONE);
    const forgotten = events(db).map((e) => [e.description, JSON.parse(e.snapshot) as unknown]);

    const unnamed = sqliteD1();
    seedPeople(unnamed);
    const nobody = { userId: null, name: null };
    const action = { id: 'a', name: 'Roadmap', assigneeId: null, assigneeName: null };
    await recordMemberRemoved(unnamed.env, TEAM, nobody, ADMIN, [...AUDIENCE]);
    await recordRoleChanged(unnamed.env, TEAM, nobody, 'member', 'admin', ADMIN);
    await recordActionAssigned(unnamed.env, DOCUMENT, action, ADMIN, 'person');

    expect(events(unnamed).map((e) => [e.description, JSON.parse(e.snapshot) as unknown])).toEqual(
      forgotten,
    );
  });

  it("keeps everybody else's name", async () => {
    const db = sqliteD1();
    seedPeople(db);
    await recordAbout(db, STAYS);
    const before = events(db);
    await deleteAccount(db.env, GONE);
    expect(events(db)).toEqual(before);
  });
});

describe('migration 0155', () => {
  it('forgets who was deleted before it, and nobody who is still here', async () => {
    const db = sqliteD1({}, { before: '0155' });
    seedPeople(db);
    db.sql.exec(
      `INSERT INTO participants (id, name, color, created_at) VALUES ('${STAYS}', 'Piet', '#336699', 1)`,
    );
    await recordAbout(db, GONE);
    await recordAbout(db, STAYS);

    applyMigration(db.sql, '0155');

    expect(mentions(db, GONE)).toEqual([]);
    expect(mentions(db, STAYS)).toHaveLength(3);
    expect(events(db).map((e) => e.description)).toEqual(
      expect.arrayContaining(['Roadmap', 'Someone · Platform', 'A member: Member → Admin']),
    );
  });
});
