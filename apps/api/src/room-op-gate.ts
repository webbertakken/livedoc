// Which client ops a session may relay (docs/specs/013-workspace/share-roles.md "The level ladder"): the room's
// role gate as one pure decision, so every rule is testable without a socket. The room acts on the answer.
import {
  isIdeaPost,
  isParticipationOp,
  isPresenceOpKind,
  isSystemOpKind,
  parseAvatarSay,
  parseStoredLevel,
  type AccessLevel,
} from '@livedoc/api-schema';
import { answersAsSelf } from './document-room-rules';
import { liveTabKindOfFrame, liveTabKindOfReplacement } from './live-tabs/live-tab-kinds';
import { scopedRenamesOrLocks, scopedSenderMayRelay, type DrawingOf } from './room-scope';

type OpGate =
  /** Never relayed, never answered. */
  | { kind: 'drop' }
  /** A live tab kind's frame or replacement, from any level: the room stores it or refuses it by what it changes. */
  | { kind: 'live-tab'; level: AccessLevel }
  /** A Participant's `el` op: through the participant content rule, never relayed as sent. */
  | { kind: 'participant-content' }
  /**
   * Relayed: unordered when `presence`. `roomWrites`: the room stores it from its ledger, since no save of its
   * sender may carry it: a Participant saves no tab, and an idea is nobody's
   * (docs/specs/012-collaboration/unsigned-contributions.md "The save").
   */
  | { kind: 'relay'; presence: boolean; roomWrites: boolean };

const DROP: OpGate = { kind: 'drop' };

// The tab fields a `tab-meta` patch never carries (the editor's tabMetaPatch skips them, META_SKIP): the tab's id is
// fixed, its elements travel on their own ops, and its articles' writing on `article` ops.
// Nor a PDF tab's stored file, which only the room's replacement moves (live-editing-and-storage.md "Replacing the
// stored file"): the room tells that patch itself.
const TAB_META_FIXED = ['id', 'elements', 'articles', 'blob', 'size'] as const;

// Whether a tab-content op keeps to the tab it names (docs/specs/013-workspace/tab-scoped-share-links.md "Realtime").
// A receiver merges a `tab` op's payload over its own tab and spreads a `tab-meta` patch over it, so a payload naming
// another id would renumber the tab on every peer: their next save then writes it over that other tab, past the
// sender's own scope.
function keepsToItsTab(op: unknown): boolean {
  const o = op as { kind?: unknown; tabId?: unknown; tab?: unknown; patch?: unknown };
  if (o.kind === 'tab') {
    const tab = o.tab as { id?: unknown } | null | undefined;
    return typeof tab === 'object' && tab !== null && tab.id === o.tabId;
  }
  if (o.kind === 'tab-meta') {
    const patch = o.patch;
    if (typeof patch !== 'object' || patch === null) return false;
    return !TAB_META_FIXED.some((key) => Object.hasOwn(patch, key));
  }
  return true;
}

// A patch of one element's fields is the room's own answer to a Participant's change, which it has judged as a whole
// element (docs/specs/013-workspace/share-roles.md "Integrity"): no client sends one.
const isRoomsOwnPatch = (op: unknown) =>
  (op as { op?: { kind?: unknown } | null }).op?.kind === 'patch';

/** The sender as the gate needs it: its server-verified role, tab scope and published key. */
export type GateSender = {
  role: unknown;
  tabScope: string | null;
  // The scoped tab already shows every card (room-session.ts): its ops may carry the board.
  tabShowsAll?: boolean;
  // A tab's text document tab, from the room's store: a scoped session may act on its tab's drawing tabs too.
  drawingOf?: DrawingOf;
  key: string | undefined;
};

export function gateClientOp(op: unknown, sender: GateSender): OpGate {
  // Presence ops (cursor / select / laser / tab-focus) are ephemeral
  // and mutate nothing, so they relay from ANY connected session —
  // that's how a view-only visitor still shows their cursor, current
  // selection, and which tab they're on to everyone else. Mutation
  // ops (tab content, document-meta) stay edit-role-only:
  // a viewer must not be able to inject edits into peers' canvases.
  // The role is the server-verified one (X-Verified-Role, re-stamped
  // in hello), not anything the client claims.
  const opKind = (op as { kind?: unknown } | null | undefined)?.kind;
  // System-only ops never relay from a client socket: they're
  // emitted exclusively by the worker via /broadcast (stamped
  // `from: 'system'`). Without this drop, any edit-role peer
  // could forge `share-revoked` with the code from their own URL
  // and force-redirect every collaborator out of the session.
  if (isSystemOpKind(opKind)) return DROP;
  // A tab-scoped session acts on its own tab only, and never on the
  // document's structure (docs/specs/013-workspace/tab-scoped-share-links.md).
  if (!scopedSenderMayRelay(op, sender.tabScope, sender.tabShowsAll ?? false, sender.drawingOf))
    return DROP;
  // Nor its tab's name, which is structure too.
  if (scopedRenamesOrLocks(op, sender.tabScope)) return DROP;
  if (!keepsToItsTab(op)) return DROP;
  if (opKind === 'el' && isRoomsOwnPatch(op)) return DROP;
  const presence = isPresenceOpKind(opKind);
  // The level ladder (docs/specs/013-workspace/share-roles.md): presence from anyone; a Participant's dots,
  // responses and ideas relay like an Editor's; its `el` op goes through the participant content rule and
  // never relays as sent; everything else needs an Editor.
  const level = parseStoredLevel(sender.role);
  // A live tab's frame is judged where it is stored (room-live-tabs.ts): an Editor's as it is, a Participant's by
  // what it touches, and a Viewer's refused there, so its sender is told.
  if (liveTabKindOfFrame(opKind) || liveTabKindOfReplacement(opKind))
    return { kind: 'live-tab', level };
  // A Viewer only looks (docs/specs/013-workspace/share-roles.md): of the presence class, a poll answer and a
  // reaction are taking part, so they need a Participant.
  if (level === 'view' && (opKind === 'poll-answer' || opKind === 'reaction')) return DROP;
  // Speaking is taking part too (docs/specs/008-canvas/avatar-mode.md "Who may speak"), and a message is held to
  // the limits here as every receiver holds it, so a malformed one reaches nobody.
  if (opKind === 'avatar-say' && (level === 'view' || !parseAvatarSay(op))) return DROP;
  // A PDF's stroke as it is drawn is a mark being made (docs/specs/035-pdf-documents/live-editing-and-storage.md "A
  // mark as it is made"): a Viewer makes none, so theirs reaches nobody.
  if (opKind === 'pdf-draft' && level === 'view') return DROP;
  // Bring Focus moves everyone's view (docs/specs/012-collaboration/bring-focus.md): running the session, so an
  // Editor's alone.
  if (opKind === 'focus-here' && level !== 'edit') return DROP;
  let roomWrites = isIdeaPost(op);
  if (!presence && level !== 'edit') {
    if (level !== 'participate') return DROP;
    if (opKind === 'el') return { kind: 'participant-content' };
    if (!isParticipationOp(op) || !answersAsSelf(op, sender.key)) return DROP;
    roomWrites = true;
  }
  // A drag preview (docs/specs/008-canvas/drag-preview.md) is presence, but shows elements moving: only
  // an editor's may reach anyone, so a viewer can never make others' elements appear to move.
  if (opKind === 'drag-preview' && sender.role !== 'edit') return DROP;
  return { kind: 'relay', presence, roomWrites };
}
