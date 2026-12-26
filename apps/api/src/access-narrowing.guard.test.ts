import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// docs/specs/015-api/api.md "Access changes end the sessions they affect": every write that takes somebody's access to
// a document away, and what ends the sessions it leaves open. A new one fails here until it is listed with the call
// that ends them; without one, whoever lost his access stays until his admission is over (room-admission.ts).

// What a statement of the api's must match to be one that may narrow access.
const NARROWS = [
  /UPDATE (?:OR IGNORE )?documents\s+SET [^`']*\b(?:team_id|owner_id|share_password|trashed_at)\s*=/g,
  /DELETE FROM (?:documents|team_members|teams|share_links)\b/g,
  /UPDATE (?:OR IGNORE )?team_members\s+SET [^`']*\bstatus\s*=/g,
  /UPDATE (?:OR IGNORE )?share_links\s+SET [^`']*\b(?:tab_id|role|level|expires_at)\s*=/g,
];

type Ends =
  // Each file that runs the write, with the calls there that end the sessions, or why none is left open.
  | { runsIn: Readonly<Record<string, readonly `${string}(`[] | { nobody: string }>> }
  // Why it leaves no session open that has lost its access, wherever it runs.
  | { nobody: string };

const NEW_DOCUMENT = { nobody: 'a document made in this very request, which nobody has open' };
const ROOM_CLOSED_ALL = { nobody: "the document's room closed every session as it changed" };
const NO_MEMBER = { nobody: 'an invitation, which opens no document' };

// By the file and function a write is in.
const ENDS: Readonly<Record<string, Ends>> = {
  'db/account.ts migrateOwnerId': { nobody: 'the same person, a guest who signed in' },
  'db/copy-sharing.ts shareCopyLikeSource': NEW_DOCUMENT,
  'db/document-removal.ts documentRemovalStatements': {
    runsIn: {
      'db/account.ts': ['purgeRooms('],
      'db/documents.ts': ['purgeRooms('],
      'db/trash.ts': ['purgeRooms('],
    },
  },
  'db/documents.ts setDocumentFolder': {
    runsIn: { 'routes/document-placement-route.ts': ['closeFormerPeopleSessions('] },
  },
  'db/documents.ts setDocumentSharePassword': {
    runsIn: { 'routes/document-share-routes.ts': ['closeShareCodeSessions('] },
  },
  'db/documents.ts upgradeDocumentSharePassword': { nobody: 'the same password, hashed anew' },
  'db/empty-document-sweep.ts MOVE_EMPTY_STALE': {
    nobody: 'nothing written in it for a month; a page left open goes with its admission',
  },
  'db/share.ts deleteShareLink': {
    runsIn: { 'routes/document-share-routes.ts': ['broadcastShareOp('] },
  },
  'db/share.ts deleteShareLinksForTab': {
    runsIn: {
      'routes/tab-removal.ts': ['broadcastShareOp('],
      'routes/workbook-version-restore.ts': ['settleRemovedTab('],
      'sheets-migration/sheet-migration-run-sweep.ts': ROOM_CLOSED_ALL,
      'sheets-migration/sheet-migration-restore-sweep.ts': ROOM_CLOSED_ALL,
    },
  },
  'db/share.ts extendShareLink': { nobody: 'the link ends later than it did' },
  'db/share.ts rescopeShareLink': {
    runsIn: { 'routes/document-share-routes.ts': ['broadcastShareOp('] },
  },
  'db/team-invite-decline.ts declineTeamInvite': NO_MEMBER,
  'db/team-invite-reminders.ts expireStaleInvites': NO_MEMBER,
  'db/team-invite-reminders.ts markInviteReminderSkipped': NO_MEMBER,
  'db/team-invites.ts acceptTeamMember': { nobody: 'somebody joins' },
  'db/team-invites.ts addTeamMember': NO_MEMBER,
  'db/team-invites.ts clearRejectedInvites': NO_MEMBER,
  'db/team-invites.ts connectInvitesByEmail': NO_MEMBER,
  'db/teams.ts deleteTeam': {
    // And detachUserFromTeams below, whose caller ends both.
    runsIn: { 'routes/teams.ts': ['closeDeletedTeamSessions('] },
  },
  'db/teams.ts detachUserFromTeams': {
    runsIn: { 'db/account.ts': ['closeMemberTeamSessions(', 'closeDeletedTeamSessions('] },
  },
  'db/teams.ts dropDeclinedInvitesTo': NO_MEMBER,
  'db/teams.ts moveTeamWork': { nobody: 'the document stays in its team; its member goes after' },
  'db/teams.ts removeTeamMemberKeepingAdmin': {
    runsIn: { 'routes/teams.ts': ['closeMemberTeamSessions('] },
  },
  'db/trash.ts restoreDocument': { nobody: 'the document comes back' },
  'db/trash.ts trashDocument': {
    runsIn: {
      'routes/document-delete-route.ts': ['broadcastDocumentTrashed('],
      'linked-spreadsheets/spreadsheet-maker.ts': NEW_DOCUMENT,
      'sheets-migration/sheet-migration-split.ts': NEW_DOCUMENT,
      'sheets-migration/sheet-migration-restore-sweep.ts': {
        nobody: 'made by the run it undoes; a page left open goes with its admission',
      },
      'pages-migration/pages-migration-run-sweep.ts': {
        nobody: 'made by the run it undoes; a page left open goes with its admission',
      },
    },
  },
  'document-room/document-outbox.ts goneTabStatements': {
    nobody: 'the one tab the link opened is gone, so its room has nothing left to send it',
  },
  'sheets-migration/sheet-migration-split.ts twinShareLinks': NEW_DOCUMENT,
};

const SRC = import.meta.dirname;
const read = (file: string) => readFileSync(join(SRC, file), 'utf8');
const sources = globSync('**/*.ts', { cwd: SRC }).filter(
  (file) => !file.endsWith('.test.ts') && !/(^|\/)test-/.test(file),
);

// The top-level function or constant a position is in.
function homeOf(source: string, at: number): string {
  const heads = [
    ...source.slice(0, at).matchAll(/^(?:export )?(?:async )?(?:function|const|class) (\w+)/gm),
  ];
  return heads.at(-1)?.[1] ?? 'top level';
}

function narrowingWrites(): string[] {
  const found = sources.flatMap((file) => {
    const source = read(file);
    return NARROWS.flatMap((statement) =>
      [...source.matchAll(statement)].map((m) => `${file} ${homeOf(source, m.index)}`),
    );
  });
  return [...new Set(found)].toSorted();
}

describe('every write that narrows access', () => {
  it('is listed with what ends the sessions it leaves open', () => {
    expect(narrowingWrites()).toEqual(Object.keys(ENDS).toSorted());
  });

  it.each(
    Object.entries(ENDS).flatMap(([write, ends]) =>
      'runsIn' in ends ? [{ write, runsIn: ends.runsIn }] : [],
    ),
  )('$write ends them wherever it runs', ({ write, runsIn }) => {
    const [home, name] = write.split(' ') as [string, string];
    // A call, or the helper of its own file that everybody else calls.
    const called = new RegExp(`^(?!\\s*(?://|\\*)).*(?<!function )\\b${name}\\(`, 'm');
    const callers = sources.filter((file) => called.test(read(file)));
    expect(callers.filter((file) => file !== home).toSorted()).toEqual(
      Object.keys(runsIn).toSorted(),
    );
    for (const [file, ends] of Object.entries(runsIn))
      if (!('nobody' in ends))
        for (const end of ends) expect(read(file), `${file} runs ${name}`).toContain(end);
  });
});
