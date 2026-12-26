import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Team, TeamInviteLink, TeamMember } from '@livedoc/api-schema';
import { TEAM_INVITE_LINK_TTL_MS } from '../db/team-invites';
import { withTestDocumentRooms } from '../test-document-room';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import { handleTeams } from './teams';
import { makeTestRouteContext } from './test-route-context';

// Who is inside a team, over real rows (docs/specs/013-workspace/teams.md "Membership" and "Shareable invite link"):
// somebody invited sees no other person until they accept, and somebody removed cannot let themselves back in.

const LINK = 'link-token';
type Detail = {
  team: Team;
  members: TeamMember[];
  memberCount: number;
  inviteLink: TeamInviteLink | null;
};
let db: SqliteD1;

async function ask(who: string, method: string, path: string, body?: unknown) {
  const jobs: Promise<unknown>[] = [];
  const ctx = makeTestRouteContext(method, `/api/teams${path}`, {
    env: db.env,
    body,
    owner: `acct_${who}`,
    sessionAccountId: `acct_${who}`,
    verifiedAccountId: `acct_${who}`,
    accountEmail: `${who}@example.com`,
    waitUntil: (job: Promise<unknown>) => void jobs.push(job),
  });
  const res = await handleTeams(ctx);
  await Promise.allSettled(jobs);
  const text = await res.text();
  return { status: res.status, text, body: (text ? JSON.parse(text) : {}) as Detail };
}

const linkIsOn = () =>
  (
    db.sql.prepare("SELECT invite_link_token AS token FROM teams WHERE id = 'team1'").get() as {
      token: string | null;
    }
  ).token !== null;
const linkEvents = () =>
  db.sql
    .prepare("SELECT event_type FROM timeline_events WHERE source_id = 'team1:invite-link'")
    .all()
    .map((row) => row.event_type);
const join = (who: string) => ask(who, 'POST', `/invite-link/${LINK}/join`);

beforeEach(() => {
  for (const level of ['info', 'warn', 'error'] as const)
    vi.spyOn(console, level).mockImplementation(() => undefined);
  db = sqliteD1();
  withTestDocumentRooms(db.env);
  db.sql.exec(`
    INSERT INTO teams (id, name, organisation, created_at, updated_at, invite_link_token, invite_link_expires_at)
      VALUES ('team1', 'Platform', 'Acme', 1, 1, '${LINK}', ${Date.now() + TEAM_INVITE_LINK_TTL_MS});
    INSERT INTO team_members (id, team_id, user_id, email, role, status, created_at, updated_at) VALUES
      ('m-ann', 'team1', 'acct_ann', 'ann@example.com', 'admin', 'joined', 1, 1),
      ('m-bob', 'team1', 'acct_bob', 'bob@example.com', 'admin', 'joined', 1, 1),
      ('m-jan', 'team1', 'acct_jan', 'jan@example.com', 'member', 'joined', 1, 1),
      ('m-eve', 'team1', 'acct_eve', 'eve@example.com', 'admin', 'invited', 1, 1),
      ('m-new', 'team1', NULL, 'new@example.com', 'member', 'invited', 1, 1),
      ('m-old', 'team1', NULL, 'old@example.com', 'member', 'declined', 1, 1);`);
});

describe('GET /api/teams/:id for somebody who has not said yes', () => {
  it('answers the team, the count and their own row, and no other person', async () => {
    const { status, body, text } = await ask('eve', 'GET', '/team1');

    expect(status).toBe(200);
    expect(body.team).toMatchObject({ name: 'Platform', organisation: 'Acme' });
    expect(body.memberCount).toBe(3);
    expect(body.members.map((m) => m.id)).toEqual(['m-eve']);
    expect(body.inviteLink).toBeNull();
    for (const other of ['ann', 'bob', 'jan', 'new', 'old']) expect(text).not.toContain(other);
  });

  it('answers the whole list once they accept', async () => {
    expect((await ask('eve', 'POST', '/team1/members/m-eve/accept')).status).toBe(200);

    const { body } = await ask('eve', 'GET', '/team1');

    expect(body.memberCount).toBe(4);
    expect(body.members).toHaveLength(6);
  });

  it('lets them decline', async () => {
    expect((await ask('eve', 'DELETE', '/team1/members/m-eve')).status).toBe(204);
    expect((await ask('eve', 'GET', '/team1')).status).toBe(404);
  });
});

describe('the invite link when somebody goes', () => {
  it('goes off with a member an Admin removes, who cannot come back by it', async () => {
    expect((await ask('ann', 'DELETE', '/team1/members/m-jan')).status).toBe(204);

    expect(linkIsOn()).toBe(false);
    expect(linkEvents()).toEqual(['team_invite_link_disabled']);
    expect((await join('jan')).status).toBe(404);
    expect((await join('jans-other-account')).status).toBe(404);
  });

  it('goes off with a removed member whose invite was read before they accepted it', async () => {
    const { removeTeamMemberKeepingAdmin } = await import('../db/teams');
    const read = { id: 'm-eve', teamId: 'team1', userId: 'acct_eve' };
    await ask('eve', 'POST', '/team1/members/m-eve/accept');

    expect(await removeTeamMemberKeepingAdmin(db.env, read, { byAdmin: true })).toEqual({
      removed: true,
      inviteLinkTurnedOff: true,
    });
  });

  it.each([
    ['a member leaves by themselves', 'jan', 'm-jan'],
    ['an Admin leaves by themselves', 'bob', 'm-bob'],
    ['an Admin withdraws an invitation', 'ann', 'm-new'],
    ['an Admin clears a rejected invitation', 'ann', 'm-old'],
    ['somebody declines', 'eve', 'm-eve'],
  ])('stays on when %s', async (_, who, row) => {
    expect((await ask(who, 'DELETE', `/team1/members/${row}`)).status).toBe(204);
    expect(linkIsOn()).toBe(true);
    expect(linkEvents()).toEqual([]);
  });

  it('stays on when the removal is refused, and when an Admin is made a Member', async () => {
    expect((await ask('jan', 'DELETE', '/team1/members/m-ann')).status).toBe(403);
    expect((await ask('ann', 'PUT', '/team1/members/m-bob', { role: 'member' })).status).toBe(200);
    expect(linkIsOn()).toBe(true);
  });

  it('is not said to go off when it was off or expired already', async () => {
    db.sql.exec('UPDATE teams SET invite_link_expires_at = 1');
    expect((await ask('ann', 'DELETE', '/team1/members/m-jan')).status).toBe(204);
    expect(linkEvents()).toEqual([]);
  });
});
