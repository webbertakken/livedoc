import type { MUTATION_OP_KINDS, PRESENCE_OP_KINDS } from './room-messages';

type RelayedOpKind = (typeof PRESENCE_OP_KINDS)[number] | (typeof MUTATION_OP_KINDS)[number];

// Which room ops leave the room under their sender's presence id (docs/specs/012-collaboration/unsigned-contributions.md
// "One rule"). The roster maps that id to a name, so an op that carries it says who sent it to everyone who receives
// it. An op is signed only where a receiver draws it beside the person or keeps it in that person's own place; every
// other kind, and every kind added later, leaves unsigned.
export const SIGNED_OP_KINDS = [
  // Where a person is, what they hold and what they show: each is drawn with their name or colour.
  'cursor',
  'select',
  'laser',
  'tab-focus',
  'avatar',
  'avatar-say',
  'viewport',
  'focus-here',
  'drag-preview',
  'text-document-caret',
  'pdf-presence',
  'pdf-draft',
  'plan-presence',
  'sheet-presence',
  // A change that lands ends its sender's drag preview; a mode switch is told with who made it.
  'tab',
  'tab-meta',
  'el',
  // A caret moves with the update its author typed.
  'text-document',
] as const satisfies readonly RelayedOpKind[];

/** What stands in for the sender of an unsigned op. Never `system`, which says the room or the api made the op. */
export const UNSIGNED_SENDER = 'unsigned';

/** The room's own ops: made by the room or the api, never by a client. */
export const SYSTEM_SENDER = 'system';

function isSignedOp(op: unknown): boolean {
  const kind = (op as { kind?: unknown } | null | undefined)?.kind;
  return (SIGNED_OP_KINDS as readonly unknown[]).includes(kind);
}

/** The sender an op leaves the room under: its presence id when the op is signed, else `UNSIGNED_SENDER`. */
export function senderShownFor(op: unknown, sender: string): string {
  return sender === SYSTEM_SENDER || isSignedOp(op) ? sender : UNSIGNED_SENDER;
}
