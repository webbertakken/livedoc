// The text boxes of a page others type in (docs/specs/035-pdf-documents/editing-text.md "Together"): each box shown
// whose name on the page a collaborator holds, with who holds it; a name the page's boxes lack places nobody. Pure.
import type { TextBox } from '@livedoc/pdf-documents';
import type { PdfPeerTyping } from './pdf-presence-held';
import { textBoxWireName } from './pdf-text-box-hold';
import { textBoxId } from './pdf-text-edit-changes';

/** Whoever types in a box of the page: their id, name and colour. */
export type PdfTextBoxTaker = {
  readonly id: string;
  readonly name: string;
  readonly color: string;
};

const NOBODY: ReadonlyMap<string, PdfTextBoxTaker> = new Map();

/** The boxes of `boxes` someone in `typing` holds, by `textBoxId`; the first to hold one keeps it. */
export function takenBoxesOf(
  typing: readonly PdfPeerTyping[],
  boxes: readonly TextBox[],
): ReadonlyMap<string, PdfTextBoxTaker> {
  if (typing.length === 0) return NOBODY;
  const taken = new Map<string, PdfTextBoxTaker>();
  for (const box of boxes) {
    const wire = textBoxWireName(box);
    const taker = typing.find((peer) => peer.box === wire);
    if (taker) taken.set(textBoxId(box), { id: taker.id, name: taker.name, color: taker.color });
  }
  return taken.size === 0 ? NOBODY : taken;
}
