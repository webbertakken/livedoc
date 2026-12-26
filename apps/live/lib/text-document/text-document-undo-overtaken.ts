// The undo steps of somebody who may only suggest, once a change from the room reached into them (docs/specs/
// 034-text-documents/live-editing-and-storage.md "Undo"). Undoing puts back what a step took out and takes out what it
// put in, whatever happened to it since: a break an Editor accepted, or a paragraph they wrote in, would be undone with
// their words. The room refuses that of a Participant, so such a step ends as the change arrives, with those before it.
import { Item, type Transaction, type UndoManager } from 'yjs';
import { ROOM_ORIGIN } from '@/lib/live-tab/live-tab-room-binding';

type Step = UndoManager['undoStack'][number];
type Ranges = Step['insertions'];

const has = (ranges: Ranges, { client, clock }: Item['id']): boolean =>
  ranges.clients
    .get(client)
    ?.some((range) => range.clock <= clock && clock < range.clock + range.len) ?? false;

const meet = (one: Ranges, other: Ranges): boolean => {
  for (const [client, ranges] of one.clients) {
    const others = other.clients.get(client);
    if (
      others &&
      ranges.some((a) => others.some((b) => a.clock < b.clock + b.len && b.clock < a.clock + a.len))
    )
      return true;
  }
  return false;
};

/** The items a transaction put in. */
function* inserted({ doc, beforeState, afterState }: Transaction): Generator<Item> {
  for (const [client, after] of afterState) {
    const before = beforeState.get(client) ?? 0;
    if (after === before) continue;
    for (const struct of doc.store.clients.get(client) ?? [])
      if (struct instanceof Item && struct.id.clock + struct.length > before) yield struct;
  }
}

/** Whether a change took out something the step put in, or wrote inside it. */
function reaches(change: Transaction, news: readonly Item[], { insertions }: Step): boolean {
  if (meet(change.deleteSet, insertions)) return true;
  return news.some((item) => {
    for (let at = parentItem(item); at; at = parentItem(at))
      if (has(insertions, at.id)) return true;
    return false;
  });
}
const parentItem = (item: Item): Item | null =>
  item.parent && '_item' in item.parent ? item.parent._item : null;

/** Ends the steps a change from the room reaches into, for as long as the person may only suggest. */
export function endOvertakenSteps(undoManager: UndoManager, mayEdit: () => boolean): void {
  const { doc } = undoManager;
  const end = (change: Transaction) => {
    // An undo manager tracks itself for as long as it is not destroyed.
    if (!undoManager.trackedOrigins.has(undoManager)) return doc.off('afterTransaction', end);
    if (change.origin !== ROOM_ORIGIN || mayEdit()) return;
    const news = [...inserted(change)];
    for (const stack of [undoManager.undoStack, undoManager.redoStack]) {
      const last = stack.findLastIndex((step) => reaches(change, news, step));
      if (last >= 0) stack.splice(0, last + 1);
    }
  };
  doc.on('afterTransaction', end);
}
