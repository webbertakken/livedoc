// A document as the Explorer lists it, and what its sidebar and pane show: the words its state, its designs and its
// lists share, apart from the components that draw them, which load with the design that draws them.
import type { AccessLevel } from '@livedoc/api-schema';
import type { DocumentListItem, SharedWithItem } from '@/lib/api-client';

// The Shared with you chip per level (docs/specs/013-workspace/share-roles.md).
export const SHARED_CHIP: Record<AccessLevel, string> = {
  edit: 'Edit',
  participate: 'Participate',
  view: 'View',
};

// Document rows render the api client's DocumentListItem directly
// (same rows the floating Explorer panel uses), so the two explorer
// surfaces can't drift apart on what a list item carries. Recent rows
// (docs/specs/013-workspace/team-shared-documents.md) may additionally carry:
//   - `team`: the team library the document lives in — a "Team"
//     visibility badge + the team as owner, and a team-scoped menu.
//   - `shared`: a document shared WITH the viewer (not theirs) — a
//     "Shared" badge, the sharer as owner, a share-link title, and a
//     "Dismiss" action. Mutually exclusive with `team`.
export type PaneDocument = DocumentListItem & {
  team?: { id: string; name: string };
  shared?: { ownerName: string | null; role: AccessLevel; shareCode: string };
};

// A document shared WITH the viewer, as a pane row. It lives in the
// sharer's library, not yours, so it carries no folder and an empty
// owner; the share code is what makes it openable. One helper so Recent
// and the Timeline's card menus build the same row.
export function sharedToPaneDocument(s: SharedWithItem): PaneDocument {
  return {
    id: s.id,
    name: s.name,
    folderId: null,
    savedAt: s.savedAt,
    shareCode: s.shareCode,
    ownerId: '',
    shared: { ownerName: s.ownerName, role: s.role, shareCode: s.shareCode },
    empty: s.empty,
  };
}

// What the sidebar tree highlights and what the right pane shows.
// "Special" nodes (`recent`, `all`, `shared`) are virtual buckets
// with no folder row behind them; `folder` is a real owned folder and
// `team` a team the signed-in user belongs to (docs/specs/013-workspace/teams.md).
export type SelectedNode =
  // The landing view (docs/specs/013-workspace/explorer-home.md): Jump Back In, Recent Activity and
  // the person's own Timeline.
  | { kind: 'home' }
  // The Timeline (docs/specs/013-workspace/timeline.md): the day-grouped feed of everything that
  // happened, with its own sidebar row and Home's See Timeline link.
  | { kind: 'timeline' }
  // The Inbox (docs/specs/013-workspace/inbox.md): what is outstanding for the reader across every
  // document, open actions assigned to / by them and unresolved threads they're in.
  | { kind: 'inbox' }
  | { kind: 'recent' }
  | { kind: 'all' }
  // Every document the reader can open, narrowed by the lens (docs/specs/013-workspace/explorer-filters.md#views).
  | { kind: 'search' }
  // Documents this user starred, personal or team (docs/specs/013-workspace/favourites.md).
  | { kind: 'favourites' }
  // The reader's tags (docs/specs/013-workspace/tags.md "The Tags page"): every tag's documents, or one tag's.
  | { kind: 'tags'; id?: string }
  | { kind: 'offline' }
  | { kind: 'shared' }
  | { kind: 'gallery' }
  | { kind: 'themes' }
  // Shape libraries (docs/specs/013-workspace/shape-libraries.md).
  | { kind: 'shape-libraries' }
  // The Trash (docs/specs/013-workspace/trash.md): a route with no sidebar row,
  // reached from Settings.
  | { kind: 'trash' }
  | { kind: 'folder'; id: string }
  | { kind: 'team'; id: string }
  | { kind: 'invites' };
