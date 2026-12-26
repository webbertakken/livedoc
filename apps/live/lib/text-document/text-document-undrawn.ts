// What this page cannot draw (docs/specs/034-text-documents/live-editing-and-storage.md "What a page cannot draw"): what
// a newer build wrote, or a broken element. The binding (`patches/y-prosemirror@1.3.7.patch`) leaves it in the live
// state as it is and puts one of these nodes where it stands; they are never written to the live state themselves.
import type { NodeSpec } from 'prosemirror-model';
import { noteUndrawnWriting } from '@/lib/server-release';

export const UNDRAWN_BLOCK = 'undrawn_block';
export const UNDRAWN_INLINE = 'undrawn_inline';

export const isUndrawn = (name: string): boolean =>
  name === UNDRAWN_BLOCK || name === UNDRAWN_INLINE;

const standIn = (tag: 'div' | 'span', group: 'block' | 'inline'): NodeSpec => ({
  group,
  inline: group === 'inline',
  atom: true,
  selectable: true,
  // Whether nothing is left in it that could be shown.
  attrs: { empty: { default: false } },
  toDOM: (node) =>
    node.attrs.empty
      ? [tag, { contenteditable: 'false', class: 'text-document-kept-hidden' }]
      : [
          tag,
          { contenteditable: 'false', class: 'text-document-kept' },
          "Content this page can't show",
        ],
});

/** The nodes the binding looks for by name. */
export const UNDRAWN_NODE_SPECS: Record<string, NodeSpec> = {
  [UNDRAWN_BLOCK]: standIn('div', 'block'),
  [UNDRAWN_INLINE]: standIn('span', 'inline'),
};

/** Hears of each thing the binding could not draw: logged once by name, and a reason to reload where a newer build is live. */
export function undrawnReporter(): (name: string, why: unknown) => void {
  const told = new Set<string>();
  return (name, why) => {
    if (told.has(name)) return;
    told.add(name);
    console.warn('[text-document] cannot draw', { name, why: String(why) });
    noteUndrawnWriting();
  };
}
