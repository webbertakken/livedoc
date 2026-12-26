// The words of changes the room never took, as the page still reads them (docs/specs/006-document/
// kinds-outside-the-canvas.md "A change the room refuses"): what its author is given to copy.
import * as Y from 'yjs';
import type { ClockRange } from './carried-updates';

type Text = { readonly item: Y.Item; readonly from: number; readonly to: number };

/** The items of the lost stretches the page still holds, each with the part of it that is lost. */
export function* lostItems(live: Y.Doc, lost: readonly ClockRange[]): Generator<Text> {
  for (const { client, clock, len } of lost) {
    const structs = live.store.clients.get(client);
    if (!structs || clock >= Y.getState(live.store, client)) continue;
    for (let at = Y.findIndexSS(structs, clock); at < structs.length; at += 1) {
      const item = structs[at]!;
      if (item.id.clock >= clock + len) break;
      if (item instanceof Y.Item && !item.deleted)
        yield {
          item,
          from: Math.max(0, clock - item.id.clock),
          to: Math.min(item.length, clock + len - item.id.clock),
        };
    }
  }
}

/** The words written in the writing itself, one line for each stretch that stands together, in the order they stand. */
export function lostWriting(live: Y.Doc, lost: readonly ClockRange[]): string[] {
  const byParent = new Map<Y.AbstractType<unknown>, Map<Y.Item, Text[]>>();
  for (const text of lostItems(live, lost)) {
    if (!(text.item.content instanceof Y.ContentString) || text.item.parentSub !== null) continue;
    const parent = text.item.parent as Y.AbstractType<unknown>;
    const ofParent = byParent.get(parent) ?? new Map<Y.Item, Text[]>();
    // Yjs joins what was typed on, so one item may hold several lost stretches, and what was kept between them.
    const ofItem = ofParent.get(text.item);
    if (ofItem) ofItem.push(text);
    else ofParent.set(text.item, [text]);
    byParent.set(parent, ofParent);
  }
  return [...byParent].flatMap(([parent, texts]) => linesOf(parent, texts));
}

function linesOf(
  parent: Y.AbstractType<unknown>,
  texts: ReadonlyMap<Y.Item, readonly Text[]>,
): string[] {
  const lines: string[] = [''];
  for (let item = parent._start; item !== null; item = item.right) {
    if (item.deleted || !item.countable) continue;
    let at = 0;
    for (const { from, to } of [...(texts.get(item) ?? [])].sort((a, b) => a.from - b.from)) {
      if (from > at) lines.push('');
      lines[lines.length - 1] += (item.content as Y.ContentString).str.slice(from, to);
      at = to;
    }
    if (at < item.length) lines.push('');
  }
  return lines.filter((line) => line.trim() !== '');
}
