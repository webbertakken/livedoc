// A page's text boxes as Editing outlines them (docs/specs/035-pdf-documents/editing-text.md "Text boxes", "Boxes as
// objects"): the page's own boxes, then those added to it, the open one though nothing is typed in it yet; each where
// it lies now, where a gesture has it or where its edit laid it; a box emptied or deleted gone, but the open one.
// Pure.
import type { TextBox } from '@livedoc/pdf-documents';
import { laidOutBox } from './pdf-text-caret';
import { isEmptied } from './pdf-text-box-place';
import type { TextBoxShown } from './usePdfTextBoxObjects';
import { type PdfTextEdits } from './usePdfTextEdits';
import { textBoxId, textEditKey } from './pdf-text-edit-changes';

export function textBoxesShown({
  boxes,
  edits,
  index,
  open,
  draft,
}: {
  boxes: readonly TextBox[];
  edits: Pick<PdfTextEdits, 'added' | 'texts' | 'laid'>;
  index: number;
  open: TextBox | null;
  draft: TextBoxShown | null;
}): TextBox[] {
  const openId = open ? textBoxId(open) : null;
  const added = edits.added.get(index) ?? [];
  const every = [
    ...boxes,
    ...added,
    ...(open?.added && !added.some((box) => textBoxId(box) === openId) ? [open] : []),
  ];
  return every.flatMap((box) => {
    const id = textBoxId(box);
    if (id !== openId && isEmptied(edits, index, box)) return [];
    if (draft && draft.first === id) return [{ ...box, corners: draft.corners }];
    const laid = edits.laid.get(textEditKey(index, box));
    return [laid ? laidOutBox(box, laid) : box];
  });
}
