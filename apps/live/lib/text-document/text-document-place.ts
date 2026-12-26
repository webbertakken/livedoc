// Where a person was in the writing, kept while the editor is made again on the state as the room holds it
// (docs/specs/034-text-documents/live-editing-and-storage.md "Refused edits"): the caret stays with the words it stood
// at, and the page where it was scrolled to.
import type { Node } from 'prosemirror-model';
import { TextSelection } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';

export type KeptPlace = {
  readonly doc: Node;
  readonly anchor: number;
  readonly head: number;
  readonly isFocused: boolean;
  readonly scrollTop: number;
};

/** A place in `before` as it is in `after`: what stands before and after the one stretch that differs keeps its own. */
export function placeAfter(before: Node, after: Node, place: number): number {
  const start = before.content.findDiffStart(after.content);
  const end = before.content.findDiffEnd(after.content);
  if (start === null || !end || place <= start) return Math.min(place, after.content.size);
  // The same letters on both sides of the difference are counted once.
  const overlap = Math.max(0, start - Math.min(end.a, end.b));
  const [from, to] = [end.a + overlap, end.b + overlap];
  return place >= from ? place + to - from : Math.min(place, to);
}

export const KeptPlace = {
  of: (view: EditorView, scroller: HTMLElement | null): KeptPlace => ({
    doc: view.state.doc,
    anchor: view.state.selection.anchor,
    head: view.state.selection.head,
    isFocused: view.hasFocus(),
    scrollTop: scroller?.scrollTop ?? 0,
  }),

  restore: (kept: KeptPlace, view: EditorView, scroller: HTMLElement | null): void => {
    const { doc } = view.state;
    const at = (place: number) => doc.resolve(placeAfter(kept.doc, doc, place));
    const selection = TextSelection.between(at(kept.anchor), at(kept.head));
    view.dispatch(view.state.tr.setSelection(selection).setMeta('addToHistory', false));
    if (kept.isFocused) view.focus();
    if (scroller) scroller.scrollTop = kept.scrollTop;
  },
} as const;
