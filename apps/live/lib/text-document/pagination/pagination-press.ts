// A press on the room a page's edge leaves (docs/specs/034-text-documents/page-layout.md "Laying out"): a page's blank
// foot and margins hold no writing, so the press lands on the body itself. The caret it places may be out of sight;
// the page stays put all the same, so a double-click's second press lands where its first did.
import { TextSelection, type EditorState } from 'prosemirror-state';
import type { DecorationSet, EditorProps } from 'prosemirror-view';

export function pagePressProps(
  spacers: (state: EditorState) => DecorationSet | undefined,
): Pick<EditorProps, 'createSelectionBetween' | 'handleDOMEvents' | 'handleScrollToSelection'> {
  // Set for as long as the editor handles such a press.
  let onNoWriting = false;
  return {
    // Between the blocks a page's edge parts, the caret goes to the block after it, never back to the page before.
    createSelectionBetween: (view, $anchor, $head) => {
      if ($anchor.pos !== $head.pos || $head.parent.inlineContent) return null;
      const here = spacers(view.state)?.find($head.pos, $head.pos) ?? [];
      return here.some((d) => d.from === d.to) ? TextSelection.between($anchor, $head) : null;
    },
    handleDOMEvents: {
      mousedown: (view, event) => {
        onNoWriting = event.target === view.dom;
        if (onNoWriting) queueMicrotask(() => (onNoWriting = false));
        return false;
      },
    },
    handleScrollToSelection: () => onNoWriting,
  };
}
