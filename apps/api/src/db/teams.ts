// teams + team_members (docs/specs/013-workspace/teams.md). Membership doubles as the invite
// store: a row with status 'invited' is a pending invite waiting in
// its owner's Invites section; `connectInvitesByEmail` fills in WHO
// the person is the first time their address shows up in a verified
// JWT, and `acceptTeamMember` is the explicit yes that makes them a
// member. Declining marks the row 'declined', and an unanswered invite
// becomes 'expired' after 28 days (team-invite-decline.ts, team-invite-reminders.ts): both are
// rejected records an Admin sees on the list, never memberships.

import type {
  Team,
  TeamListItem,
  TeamMember,
  TeamMemberStatus,
  TeamRole,
} from '@livedoc/api-schema';
import type { Env } from '../types';
import { blobGiveOwnerChangeStatement, logBlobsGiven } from './blob-gives';
import { imageGrantOwnerChangeStatement } from './image-grants';
import { partSharedTabs } from '../room-share-client';

// TEAM_COLS / JOINED_COUNT / TeamRow / rowToTeam are shared with the
// invite machinery in team-invites.ts.
export const TEAM_COLS = 'id, name, organisation, created_at, updated_at';
const MEMBER_COLS = 'id, team_id, user_id, email, role, status, created_at, updated_at';

// Joined-members subquery used everywhere a member count surfaces:
// pending invites are not members, so they never inflate the number.
export const JOINED_COUNT = `(SELECT COUNT(*) FROM team_members c WHERE c.team_id = t.id AND c.status = 'joined')`;

export type TeamRow = {
  id: string;
  name: string;
  organisation: string | null;
  created_at: number;
  updated_at: number;
};

type MemberRow = {
  id: string;
  team_id: string;
  user_id: string | null;
  email: string | null;
  role: string;
  status: string | null;
  created_at: number;
  updated_at: number;
};

export function rowToTeam(row: TeamRow): Team {
  return {
    id: row.id,
    name: row.name,
    organisation: row.organisation,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// The rows that are (or may become) a membership. A rejected row ('declined' / 'expired') is a record
// an Admin reads on the list, so every permission check starts from these two only. NULL counts as
// open for the same reason memberStatus reads it as 'joined'.
export function openMemberSql(column = 'status'): string {
  return `(${column} IS NULL OR ${column} IN ('invited', 'joined'))`;
}

// Defensive default mirrors the migration backfill: an unknown / NULL status reads as 'joined' so a
// drifted row can't lock a real member out of their own team.
export function memberStatus(raw: string | null): TeamMemberStatus {
  return raw === 'invited' || raw === 'declined' || raw === 'expired' ? raw : 'joined';
}

function rowToMember(row: MemberRow): TeamMember {
  return {
    id: row.id,
    teamId: row.team_id,
    userId: row.user_id,
    email: row.email,
    role: row.role === 'admin' ? 'admin' : 'member',
    status: memberStatus(row.status),
    // Filled in by listTeamMembers via the participants join; the bare
    // row mapping leaves it null.
    name: null,
    pictureUrl: null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// Teams the user has JOINED — pending invites live in
// listInvitesByUser instead, so an un-accepted invite never shows up
// as a membership (docs/specs/013-workspace/teams.md accept/decline).
export async function listTeamsByUser(env: Env, userId: string): Promise<TeamListItem[]> {
  const result = await env.DB.prepare(
    `SELECT t.id, t.name, t.organisation, t.created_at, t.updated_at,
            m.role AS my_role,
            ${JOINED_COUNT} AS member_count
     FROM teams t
     JOIN team_members m ON m.team_id = t.id AND m.user_id = ? AND m.status = 'joined'
     ORDER BY t.name ASC`,
  )
    .bind(userId)
    .all<TeamRow & { my_role: string; member_count: number }>();
  return (result.results ?? []).map((row) => ({
    ...rowToTeam(row),
    myRole: row.my_role === 'admin' ? 'admin' : 'member',
    memberCount: row.member_count,
  }));
}

export async function getTeam(env: Env, id: string): Promise<Team | null> {
  const row = await env.DB.prepare(`SELECT ${TEAM_COLS} FROM teams WHERE id = ?`)
    .bind(id)
    .first<TeamRow>();
  return row ? rowToTeam(row) : null;
}

// Admins first, then alphabetical by address, so the list reads "who runs this" before "who's in it". Each
// connected member's display name comes from their participant profile (docs/specs/013-workspace/teams.md), so the
// list shows real names ("Anna Smith"), not just the prettified invite email; pending and profile-less rows read
// null and the client falls back to the email. A JOINED member's published profile picture rides along
// (docs/specs/014-identity/profile-picture.md §5): the list is read only by signed-in members, and a pending
// invitee has not joined anyone yet. Exported for the query-plan guard in team-members.test.ts.
export const LIST_TEAM_MEMBERS_SQL = `SELECT tm.id, tm.team_id, tm.user_id, tm.email, tm.role, tm.status, tm.created_at,
         tm.updated_at, p.name AS participant_name, p.picture_url AS participant_picture_url
    FROM team_members tm
    LEFT JOIN participants p ON p.id = tm.user_id
   WHERE tm.team_id = ?
   ORDER BY CASE tm.role WHEN 'admin' THEN 0 ELSE 1 END, tm.email ASC`;

export async function listTeamMembers(env: Env, teamId: string): Promise<TeamMember[]> {
  const result = await env.DB.prepare(LIST_TEAM_MEMBERS_SQL)
    .bind(teamId)
    .all<MemberRow & { participant_name: string | null; participant_picture_url: string | null }>();
  return (result.results ?? []).map((row) => {
    const m = rowToMember(row);
    if (!m.userId) return m;
    return {
      ...m,
      name: row.participant_name ?? null,
      pictureUrl: m.status === 'joined' ? (row.participant_picture_url ?? null) : null,
    };
  });
}

// The caller's own membership row in a team — the permission check
// every team route starts from. Null = not a member, which includes a
// rejected invite: it grants nothing, not even a read of the team.
export async function getMembership(
  env: Env,
  teamId: string,
  userId: string,
): Promise<TeamMember | null> {
  const row = await env.DB.prepare(
    `SELECT ${MEMBER_COLS} FROM team_members
      WHERE team_id = ? AND user_id = ? AND ${openMemberSql()}`,
  )
    .bind(teamId, userId)
    .first<MemberRow>();
  return row ? rowToMember(row) : null;
}

export async function getTeamMember(env: Env, memberId: string): Promise<TeamMember | null> {
  const row = await env.DB.prepare(`SELECT ${MEMBER_COLS} FROM team_members WHERE id = ?`)
    .bind(memberId)
    .first<MemberRow>();
  return row ? rowToMember(row) : null;
}

// Create the team plus the creator's Admin member row in one batch so
// a half-created team (no admin) can't exist.
export async function createTeam(
  env: Env,
  t: { id: string; name: string; organisation: string | null },
  creator: { userId: string; email: string | null },
): Promise<Team> {
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO teams (id, name, organisation, created_at, updated_at) VALUES (?, ?, ?, ?, ?)`,
    ).bind(t.id, t.name, t.organisation, now, now),
    env.DB.prepare(
      `INSERT INTO team_members (id, team_id, user_id, email, role, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'admin', 'joined', ?, ?)`,
    ).bind(crypto.randomUUID(), t.id, creator.userId, creator.email, now, now),
  ]);
  return { id: t.id, name: t.name, organisation: t.organisation, createdAt: now, updatedAt: now };
}

export async function updateTeam(
  env: Env,
  id: string,
  patch: { name?: string; organisation?: string | null },
): Promise<void> {
  const now = Date.now();
  // Partial UPDATE, same semantics as a folder rename: undefined = leave
  // the column alone (organisation may be set to null explicitly).
  if (patch.name !== undefined) {
    await env.DB.prepare('UPDATE teams SET name = ?, updated_at = ? WHERE id = ?')
      .bind(patch.name, now, id)
      .run();
  }
  if (patch.organisation !== undefined) {
    await env.DB.prepare('UPDATE teams SET organisation = ?, updated_at = ? WHERE id = ?')
      .bind(patch.organisation, now, id)
      .run();
  }
}

// A document that went home to its owner as its team was deleted.
export type HomedDocument = { id: string; ownerId: string };

// Answers the documents that went home, the latest saved first: whoever else has one open loses it, so the caller
// ends their sessions (closeDeletedTeamSessions, docs/specs/015-api/api.md).
export async function deleteTeam(env: Env, id: string): Promise<HomedDocument[]> {
  // Re-home the team's documents to the root of their owners' Documents FIRST
  // (docs/specs/013-workspace/team-shared-documents.md): deleting a team must never destroy members' work. Each
  // team document already carries an owner_id (its creator, or whoever a
  // move-out transferred it to), so clearing team_id + folder_id returns
  // it to that owner's personal library. The team's folders are dropped
  // (a team's folder tree doesn't map onto a personal one). Explicit
  // deletes (not FK CASCADE — SQLite enforcement is opt-in via PRAGMA),
  // mirroring deleteFolder's re-home-then-delete rationale.
  const homed = await env.DB.prepare(
    'UPDATE documents SET team_id = NULL, folder_id = NULL WHERE team_id = ? RETURNING id, owner_id, saved_at',
  )
    .bind(id)
    .all<{ id: string; owner_id: string; saved_at: number }>();
  await env.DB.prepare('DELETE FROM folders WHERE team_id = ?').bind(id).run();
  await env.DB.prepare('DELETE FROM team_members WHERE team_id = ?').bind(id).run();
  await env.DB.prepare('DELETE FROM teams WHERE id = ?').bind(id).run();
  return (homed.results ?? [])
    .toSorted((a, b) => b.saved_at - a.saved_at)
    .map((d) => ({ id: d.id, ownerId: d.owner_id }));
}

// The last-admin guard inside the write itself (docs/specs/013-workspace/teams.md): a row that is a joined admin
// changes only while another joined admin remains, checked in the same statement. Counting first and writing
// after let two admins demoting each other, or one leaving while removed, both pass and leave none.
// The other admin must be another PERSON, not a second row of the same user, so removing every row a
// user holds can never take the last admin with it.
const KEEPS_AN_ADMIN = `(role != 'admin' OR status != 'joined' OR EXISTS (
    SELECT 1 FROM team_members other
     WHERE other.team_id = team_members.team_id AND other.id != team_members.id
       AND (team_members.user_id IS NULL OR other.user_id IS NOT team_members.user_id)
       AND other.role = 'admin' AND other.status = 'joined'))`;

/** The member's role set, unless that would leave the team no joined admin; whether it changed. */
export async function updateTeamMemberRoleKeepingAdmin(
  env: Env,
  memberId: string,
  role: TeamRole,
): Promise<boolean> {
  const guard = role === 'admin' ? '1' : KEEPS_AN_ADMIN;
  const res = await env.DB.prepare(
    `UPDATE team_members SET role = ?, updated_at = ? WHERE id = ? AND ${guard}`,
  )
    .bind(role, Date.now(), memberId)
    .run();
  return (res.meta?.changes ?? 0) > 0;
}

/**
 * The member removed, unless that would leave the team no joined admin; whether it went. Every other
 * row the same user holds in that team goes with it, in the same batch and only once the guarded row
 * is gone, so a duplicate left over from before the unique (team_id, user_id) index (migration 0083)
 * cannot keep a removed person in the team.
 *
 * An Admin's removal of somebody inside turns the invite link off with it, since they know its address
 * (docs/specs/013-workspace/teams.md "Shareable invite link"). Decided on the row as the batch finds it and before the
 * row goes, so an invite accepted a moment ago counts as inside.
 */
export async function removeTeamMemberKeepingAdmin(
  env: Env,
  member: { id: string; teamId: string; userId: string | null },
  { byAdmin }: { byAdmin: boolean },
): Promise<{ removed: boolean; inviteLinkTurnedOff: boolean }> {
  const now = Date.now();
  const [link, removed] = await env.DB.batch<unknown>([
    env.DB.prepare(
      `UPDATE teams SET invite_link_token = NULL, invite_link_expires_at = NULL, updated_at = ?1
        WHERE id = ?2 AND ?3 = 1 AND invite_link_token IS NOT NULL AND invite_link_expires_at > ?1
          AND EXISTS (SELECT 1 FROM team_members
                       WHERE id = ?4 AND team_id = ?2 AND status = 'joined' AND ${KEEPS_AN_ADMIN})`,
    ).bind(now, member.teamId, byAdmin ? 1 : 0, member.id),
    env.DB.prepare(`DELETE FROM team_members WHERE id = ? AND ${KEEPS_AN_ADMIN}`).bind(member.id),
    env.DB.prepare(
      `DELETE FROM team_members WHERE team_id = ?1 AND user_id = ?2
          AND NOT EXISTS (SELECT 1 FROM team_members WHERE id = ?3)`,
    ).bind(member.teamId, member.userId, member.id),
  ]);
  return {
    removed: (removed?.meta.changes ?? 0) > 0,
    inviteLinkTurnedOff: (link?.meta.changes ?? 0) > 0,
  };
}

// The last-admin guard's input (docs/specs/013-workspace/teams.md): how many JOINED admin rows
// the team has. Status-filtered on purpose — a pending invite that
// was promoted to admin hasn't accepted responsibility for the team,
// so it must not satisfy the "someone can still manage this" check.
export async function countTeamAdmins(env: Env, teamId: string): Promise<number> {
  const row = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM team_members WHERE team_id = ? AND role = 'admin' AND status = 'joined'`,
  )
    .bind(teamId)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

// The account ids of a team's joined admins (docs/specs/014-identity/profile-and-email-notifications.md): who gets told
// when someone responds to an invite. Only `joined` rows with a connected
// user_id qualify — a pending-admin invite has no identity to email yet,
// and a member isn't an admin. The notification layer resolves each id to a
// verified address via email_lifecycle.
export async function listTeamAdminUserIds(env: Env, teamId: string): Promise<string[]> {
  const { results } = await env.DB.prepare(
    `SELECT user_id FROM team_members
      WHERE team_id = ? AND role = 'admin' AND status = 'joined' AND user_id IS NOT NULL`,
  )
    .bind(teamId)
    .all<{ user_id: string }>();
  return (results ?? []).map((r) => r.user_id);
}

// Account deletion (docs/specs/014-identity/profile-and-email-notifications.md): detach a user from every team BEFORE
// their rows are wiped. Without this the dead account id lingered as a
// ghost member — and when it was the only joined admin, the team
// became permanently unmanageable (every admin-gated action counted
// the dead row via countTeamAdmins), while the account wipe's
// documents DELETE destroyed the team-library documents they created.
//
// Per team:
//   - Last joined member → the team dies with the account
//     (deleteTeam; nobody is left for its library to belong to).
//   - Otherwise their team-library documents transfer to an HEIR (the
//     longest-standing remaining joined member, admins first) so the
//     shared work survives — mirroring deleteTeam's "never destroy
//     members' work" rule — their membership row is removed, and the
//     heir is promoted when no joined admin remains.
// Move a departing user's team documents + team folders onto another member.
//
// Ownership of a team document is more than an audit field: every access gate
// honours `owner_id` BEFORE it checks membership (and the owner-only routes,
// share links and passwords among them, check nothing else), so work left
// owned by somebody who has gone stays open to them. The folders go too, so
// no team row is left owned by a departed (or deleted) account.
async function moveTeamWork(env: Env, teamId: string, fromUserId: string, toUserId: string) {
  // Their images in these documents keep serving once the documents are someone else's, and the files the documents
  // hold are the new owner's too, given as rows (docs/specs/006-document/blob-store.md "A row is given").
  const [given, , moved] = await env.DB.batch<{ id: string }>([
    blobGiveOwnerChangeStatement(
      env,
      toUserId,
      'd.owner_id = ?3 AND d.team_id = ?4',
      [fromUserId, teamId],
      Date.now(),
    ),
    imageGrantOwnerChangeStatement(
      env,
      'd.owner_id = ?2 AND d.team_id = ?3',
      [fromUserId, teamId],
      Date.now(),
    ),
    env.DB.prepare(
      'UPDATE documents SET owner_id = ? WHERE owner_id = ? AND team_id = ? RETURNING id',
    ).bind(toUserId, fromUserId, teamId),
  ]);
  await partSharedTabs(
    env,
    (moved?.results ?? []).map((d) => d.id),
  );
  logBlobsGiven(given?.meta.changes ?? 0, 'owner', `team:${teamId}`);
  await env.DB.prepare('UPDATE folders SET owner_id = ? WHERE owner_id = ? AND team_id = ?')
    .bind(toUserId, fromUserId, teamId)
    .run();
}

// A member leaving or being removed (docs/specs/013-workspace/teams.md + docs/specs/013-workspace/team-shared-documents.md): hand what they made
// in the team to the remaining joined member detachUserFromTeams would pick,
// the earliest admin, else the earliest member. Call BEFORE the membership
// row goes. A no-op when nobody else has joined.
export async function handTeamWorkToHeir(env: Env, teamId: string, userId: string): Promise<void> {
  const heir = await env.DB.prepare(
    `SELECT user_id FROM team_members
      WHERE team_id = ? AND user_id != ? AND status = 'joined' AND user_id IS NOT NULL
      ORDER BY (role = 'admin') DESC, created_at ASC, id ASC
      LIMIT 1`,
  )
    .bind(teamId, userId)
    .first<{ user_id: string }>();
  if (heir) await moveTeamWork(env, teamId, userId, heir.user_id);
}

// What a closing account leaves open behind it: the teams it left, and those that went with it. The caller ends the
// sessions either way (closeMemberTeamSessions, closeDeletedTeamSessions).
export type DetachedTeams = {
  left: string[];
  deleted: { teamId: string; documents: HomedDocument[] }[];
};

export async function detachUserFromTeams(env: Env, userId: string): Promise<DetachedTeams> {
  const detached: DetachedTeams = { left: [], deleted: [] };
  const memberships = await env.DB.prepare(
    'SELECT id, team_id, status FROM team_members WHERE user_id = ?',
  )
    .bind(userId)
    .all<{ id: string; team_id: string; status: string }>();
  for (const m of memberships.results ?? []) {
    const others = await env.DB.prepare(
      `SELECT id, user_id, role FROM team_members
        WHERE team_id = ? AND user_id != ? AND status = 'joined' AND user_id IS NOT NULL
        ORDER BY created_at ASC, id ASC`,
    )
      .bind(m.team_id, userId)
      .all<{ id: string; user_id: string; role: string }>();
    const remaining = others.results ?? [];
    if (m.status === 'joined' && remaining.length === 0) {
      detached.deleted.push({ teamId: m.team_id, documents: await deleteTeam(env, m.team_id) });
      continue;
    }
    const heir = remaining.find((r) => r.role === 'admin') ?? remaining[0];
    if (heir) await moveTeamWork(env, m.team_id, userId, heir.user_id);
    await env.DB.prepare('DELETE FROM team_members WHERE id = ?').bind(m.id).run();
    if (m.status === 'joined') detached.left.push(m.team_id);
    if (heir && !remaining.some((r) => r.role === 'admin')) {
      await env.DB.prepare(`UPDATE team_members SET role = 'admin' WHERE id = ?`)
        .bind(heir.id)
        .run();
    }
  }
  await dropDeclinedInvitesTo(env, userId);
  // The invites they sent stay with their teams, without naming who sent them. A whole-table write, once per account
  // closed.
  await env.DB.prepare('UPDATE team_members SET invited_by = NULL WHERE invited_by = ?')
    .bind(userId)
    .run();
  return detached;
}

// The invitations a closing account turned down from the email, before it ever claimed them, are rows keyed by its
// address alone (user_id NULL, status 'declined'); they go with the account, so no members list keeps the address of
// someone who has gone. An invitation still waiting is the inviter's, to an address rather than to the account, and
// stays. Matched in any case: a whole-table read, run once per account closed.
async function dropDeclinedInvitesTo(env: Env, userId: string): Promise<void> {
  const res = await env.DB.prepare(
    `DELETE FROM team_members
      WHERE user_id IS NULL AND status = 'declined'
        AND lower(email) = (SELECT lower(email) FROM identity_users WHERE id = ?)`,
  )
    .bind(userId)
    .run();
  const dropped = res.meta?.changes ?? 0;
  if (dropped > 0) console.info(`[teams] declined_invites_dropped count=${dropped}`);
}

// Joined-member count for a team (the public "N members" number the
// invite-link landing shows). Excludes pending invites.
export async function countJoinedMembers(env: Env, teamId: string): Promise<number> {
  const row = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM team_members WHERE team_id = ? AND status = 'joined'`,
  )
    .bind(teamId)
    .first<{ n: number }>();
  return row?.n ?? 0;
}
