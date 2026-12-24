// What a room op puts in a document, held to the rules a save is held to
// (docs/specs/012-collaboration/realtime-conflict-resolution.md "Content is held to a save's rules"). The room runs
// it before it relays an Editor's op, and an editor before it applies one, so a peer never draws an element that the
// api would not store. Pure.
import {
  isRecord,
  settleIncomingElement,
  settleIncomingTab,
  settleTabFields,
} from '@livedoc/document';

/**
 * The op with its elements migrated and their styles settled, itself when nothing needed it; null for one holding an
 * element or a tab that a save would refuse. An op that carries no content passes.
 */
export function settleContentOp<T>(op: T): T | null {
  if (!isRecord(op)) return op;
  switch (op.kind) {
    case 'tab': {
      const tab = settleIncomingTab(op.tab);
      if (tab === null) return null;
      return tab === op.tab ? op : { ...op, tab };
    }
    case 'el': {
      const change = op.op;
      if (!isRecord(change) || (change.kind !== 'add' && change.kind !== 'update')) return op;
      const element = settleIncomingElement(change.element);
      if (element === null) return null;
      return element === change.element ? op : { ...op, op: { ...change, element } };
    }
    case 'tab-meta': {
      if (!isRecord(op.patch)) return null;
      if (op.patch.name !== undefined && typeof op.patch.name !== 'string') return null;
      const patch = settleTabFields(op.patch);
      return patch === op.patch ? op : { ...op, patch };
    }
    default:
      return op;
  }
}
