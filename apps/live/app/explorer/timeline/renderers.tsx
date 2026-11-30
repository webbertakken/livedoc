'use client';

// LiveDoc's timeline renderers (docs/specs/013-workspace/timeline.md §7).
//
// These are the half of the Timeline that knows about this product:
// which route a card opens, what its preview shows, and when to say
// "you" instead of a name. The components in @livedoc/ui take this
// registry as a prop and never import a route themselves, which is what
// lets a per-document feed reuse them without inheriting the Explorer's
// copy.
//
// Copy rule (docs/specs/013-workspace/timeline.md §2): a card's TITLE is the subject (the document,
// the team, the token) and its REASON LINE is the stored Title Case
// category ("Document Created"). Renderers therefore set `subject` and
// leave `label` to fall back to `event.title`, so every card and every
// collapsed stack draws its wording from the same field and the feed
// can't drift into a mix of "created" and "Created". People and detail
// go in `meta`.

import type {
  TimelineEvent,
  TimelineRenderer,
  TimelineRendererContext,
  TimelineRendererRegistry,
} from '@livedoc/ui';
import { SourceTypeIcon } from '@livedoc/ui';
import { isAutomation } from '@livedoc/api-schema';
import { DocumentThumbnail } from '@/components/panels/DocumentThumbnail';
import { EVENT_ICONS } from './icons';
import { requestOpenSettings } from '@/lib/open-settings';
import { explorerPathFor } from '../routes';
import { assignAppLocation } from '@/lib/app-location';
import { actorName, isMine, snapshotString as str } from './event-person';

function icon(event: TimelineEvent) {
  return EVENT_ICONS[event.eventType] ?? <SourceTypeIcon sourceType={event.sourceType} />;
}

// An agent's action names its person, then the Automation label (docs/specs/013-workspace/timeline.md §1 `via`).
function withAutomation(meta: string, event: TimelineEvent): string {
  return isAutomation(event.snapshot) ? `${meta} · Automation` : meta;
}

function byActor(event: TimelineEvent, ctx: TimelineRendererContext): string {
  return withAutomation(isMine(event, ctx) ? 'by you' : `by ${actorName(event, ctx)}`, event);
}

// The document's snapshot, filling the card's preview box. Reuses the
// Explorer's own thumbnail component, so this inherits its lazy
// intersection-observer fetch, its blob-URL auth handling, and its
// stable placeholder: a feed of fifty cards doesn't fire fifty renders
// for documents the reader never scrolls to.
function preview(event: TimelineEvent, ctx: TimelineRendererContext) {
  const documentId = str(event.snapshot, 'documentId');
  if (!documentId) return undefined;
  return (
    <DocumentThumbnail
      ownerId={ctx.viewerId}
      documentId={documentId}
      // The event's own timestamp as the cache-bust key. The coalesced
      // edit event's timestamp walks forward through a day, so an
      // actively-edited document re-fetches; a months-old card keeps
      // serving its cached snapshot rather than re-rendering on scroll.
      version={event.occurredAt}
      className="h-full w-full"
    />
  );
}

const documentRenderer: TimelineRenderer = (event, ctx) => {
  const name = str(event.snapshot, 'documentName') ?? 'A document';
  const documentId = str(event.snapshot, 'documentId');
  // No id, no link: a row from an older worker (or one whose snapshot
  // lost its id) must not point the reader at nothing. The card dims
  // itself when there's no handler.
  const open = documentId
    ? () => assignAppLocation(`/document/${encodeURIComponent(documentId)}`)
    : undefined;
  // `description: null` clears the stored line: the reason line already
  // says what happened and the title already names the document, so
  // repeating either underneath is noise. Comments are the exception.
  const base = {
    icon: icon(event),
    subject: name,
    onClick: open,
    preview: preview(event, ctx),
    description: null,
  };

  switch (event.eventType) {
    case 'document_edited':
      return { ...base, meta: byActor(event, ctx) };
    case 'document_duplicated': {
      const source = str(event.snapshot, 'sourceName');
      return { ...base, meta: source ? `Copy of ${source}` : undefined };
    }
    case 'document_moved':
      return { ...base, meta: `To ${str(event.snapshot, 'destination') ?? 'a folder'}` };
    case 'team_document_added':
      return { ...base, meta: str(event.snapshot, 'teamName') ?? undefined };
    case 'team_document_removed': {
      // Who has it now. A non-owner pulling a team document out takes
      // ownership of it (docs/specs/013-workspace/team-shared-documents.md), so this is the part a reader of the
      // TEAM's copy of this event actually needs.
      const owner = str(event.snapshot, 'newOwnerName');
      return {
        ...base,
        meta: owner ? `Now owned by ${owner}` : (str(event.snapshot, 'teamName') ?? undefined),
      };
    }
    case 'comment_added':
    case 'comment_resolved':
      // The stored description holds the comment's words (for a
      // resolution, the thread's opening comment), which is the whole
      // reason to look, so it stays. The person goes in the meta,
      // because on a shared document "who" is the next thing worth
      // knowing.
      return {
        ...base,
        meta: withAutomation(actorName(event, ctx), event),
        description: undefined,
      };
    case 'action_assigned': {
      // The action's name is what the card is really about, so it gets
      // the description line rather than the quiet meta; who it went to
      // trails the time.
      const assignee = str(event.snapshot, 'assigneeName');
      return {
        ...base,
        description: str(event.snapshot, 'actionName') ?? null,
        meta: assignee ? `To ${assignee}` : undefined,
      };
    }
    case 'action_completed':
      return {
        ...base,
        description: str(event.snapshot, 'actionName') ?? null,
        meta: byActor(event, ctx),
      };
    case 'document_offline':
      return { ...base, meta: 'Kept only in this browser' };
    case 'document_opened_by_visitor':
    case 'document_copied_by_visitor':
      return {
        ...base,
        meta: str(event.snapshot, 'visitorName') ?? 'Someone with the share link',
      };
    default:
      return base;
  }
};

const teamRenderer: TimelineRenderer = (event, ctx) => {
  const teamId = str(event.snapshot, 'teamId');
  const team = str(event.snapshot, 'teamName') ?? 'A team';
  const member = str(event.snapshot, 'memberName');
  const open = teamId
    ? () => assignAppLocation(explorerPathFor({ kind: 'team', id: teamId }))
    : undefined;
  const base = { icon: icon(event), subject: team, onClick: open, description: null };
  const who = isMine(event, ctx) ? 'You' : (member ?? 'Someone');

  switch (event.eventType) {
    case 'team_invite_received':
      return {
        ...base,
        meta: 'Open Invites to accept or decline',
        // A pending invite grants no access to the team page (docs/specs/013-workspace/teams.md),
        // so this points where the reader can actually act.
        onClick: () => assignAppLocation('/explorer/invites'),
      };
    case 'team_invite_accepted':
    case 'team_invite_declined':
    case 'team_member_joined':
    case 'team_member_left':
    case 'team_member_removed':
      return { ...base, meta: who };
    case 'team_renamed': {
      const previous = str(event.snapshot, 'previousName');
      return { ...base, meta: previous ? `Was ${previous}` : undefined };
    }
    case 'team_role_changed':
      return {
        ...base,
        meta: `${member ?? 'A member'} is now ${str(event.snapshot, 'toRole') ?? 'changed'}`,
      };
    default:
      return base;
  }
};

const accountRenderer: TimelineRenderer = (event) => {
  const base = { icon: icon(event), description: null };
  const token = str(event.snapshot, 'tokenName') ?? 'API token';
  const theme = str(event.snapshot, 'themeName') ?? 'A theme';
  const folder = str(event.snapshot, 'folderName') ?? 'A folder';
  // Tokens live in Settings, which opens in place over the feed.
  const tokens = () => requestOpenSettings('tokens');
  switch (event.eventType) {
    case 'token_created':
    case 'token_revoked':
      return { ...base, subject: token, onClick: tokens };
    case 'token_expiring':
      return {
        ...base,
        subject: token,
        meta: 'Rotate it before it lapses to keep connected tools working',
        onClick: tokens,
      };
    case 'theme_saved':
      return {
        ...base,
        subject: theme,
        onClick: () => assignAppLocation('/explorer/themes'),
      };
    case 'theme_deleted':
      return { ...base, subject: theme };
    case 'folder_created': {
      // The folder's own Explorer page. A deleted folder has no id in
      // its snapshot (there is nothing left to open), so it stays inert.
      const folderId = str(event.snapshot, 'folderId');
      return {
        ...base,
        subject: folder,
        onClick: folderId
          ? () => assignAppLocation(explorerPathFor({ kind: 'folder', id: folderId }))
          : undefined,
      };
    }
    case 'folder_deleted':
      return { ...base, subject: folder };
    case 'image_uploaded': {
      const count = typeof event.snapshot.count === 'number' ? event.snapshot.count : 1;
      return {
        ...base,
        subject: count === 1 ? '1 image' : `${count} images`,
        onClick: () => assignAppLocation('/explorer/images'),
      };
    }
    default:
      return base;
  }
};

export const TIMELINE_RENDERERS: TimelineRendererRegistry = {
  document: documentRenderer,
  team: teamRenderer,
  account: accountRenderer,
};
