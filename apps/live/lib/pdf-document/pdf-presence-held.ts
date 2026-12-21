// What a person holds in a PDF, both ways (docs/specs/035-pdf-documents/live-editing-and-storage.md "Presence"):
// ours, the text box typed in (editing-text.md "Together"), else the field that has the keys, else the first mark
// selected, else the text selected, while focus is within the surface, and never a Viewer's; a collaborator's, the
// mark they hold where it lies on a page, their text selection on a page, the field they are in, or the box they type
// in.
import type { PdfPresenceHeld } from '@livedoc/api-schema';
import type { Mark, TextSpan } from '@livedoc/pdf-documents';
import type { PdfPresencePeer } from './pdf-presence-store';
import type { PdfBoxHeld } from './pdf-text-box-hold';
import type { PdfMarksChosen } from './usePdfMarkSelection';

/** The text selected, on its page by name: a column's spans travel as their outer range. */
export type PdfHeldText = { readonly page: string; readonly spans: readonly TextSpan[] };

/** What this person holds: the mark given the keys, else the text selected; nothing for a Viewer or out of focus. */
export function heldOf({
  box,
  chosen,
  text,
  field,
  focused,
  reviews,
}: {
  // The text box this person types in, while they hold it.
  box: PdfBoxHeld | null;
  chosen: PdfMarksChosen | null;
  text: PdfHeldText | null;
  // The field that has the keys, by its page's name and its place in that page's tab order.
  field: { readonly page: string; readonly at: number } | null;
  focused: boolean;
  // The session reviews: a Viewer holds nothing.
  reviews: boolean;
}): PdfPresenceHeld | null {
  if (!focused || !reviews) return null;
  if (box) return { what: 'typing', page: box.page, name: box.name };
  if (field) return { what: 'field', page: field.page, at: field.at };
  const first = chosen?.ids[0];
  if (first) return { what: 'mark', name: first };
  const from = text?.spans[0];
  const to = text?.spans.at(-1);
  return text && from && to && to[1] > from[0]
    ? { what: 'text', page: text.page, first: from[0], last: to[1] - 1 }
    : null;
}

/** A collaborator holding a mark of a page, and the mark as the page has it. */
export type PdfPeerHold = {
  readonly id: string;
  readonly name: string;
  readonly color: string;
  readonly mark: Mark;
};

/** A collaborator in a field of a page: its place in the page's tab order. */
export type PdfPeerField = {
  readonly id: string;
  readonly name: string;
  readonly color: string;
  readonly at: number;
};

const NO_FIELDS: readonly PdfPeerField[] = [];

/** The collaborators in a field of the page named `page` (fields.md "Together"). */
export function peerFieldsOn(
  peers: readonly PdfPresencePeer[],
  page: string,
): readonly PdfPeerField[] {
  const fields = peers.flatMap((peer) => {
    const held = peer.place.held;
    return held?.what === 'field' && held.page === page
      ? [{ id: peer.id, name: peer.name, color: peer.color, at: held.at }]
      : [];
  });
  return fields.length === 0 ? NO_FIELDS : fields;
}

/** A collaborator's text selection on a page: its first and last character. */
export type PdfPeerText = {
  readonly id: string;
  readonly name: string;
  readonly color: string;
  readonly first: number;
  readonly last: number;
};

/** A collaborator typing in a text box of a page: the box's name on the page. */
export type PdfPeerTyping = {
  readonly id: string;
  readonly name: string;
  readonly color: string;
  readonly box: string;
};

const NO_TYPING: readonly PdfPeerTyping[] = [];

/** The collaborators typing in a text box of the page named `page` (editing-text.md "Together"). */
export function peerTypingOn(
  peers: readonly PdfPresencePeer[],
  page: string,
): readonly PdfPeerTyping[] {
  const typing = peers.flatMap((peer) => {
    const held = peer.place.held;
    return held?.what === 'typing' && held.page === page
      ? [{ id: peer.id, name: peer.name, color: peer.color, box: held.name }]
      : [];
  });
  return typing.length === 0 ? NO_TYPING : typing;
}

const NO_HOLDS: readonly PdfPeerHold[] = [];
const NO_TEXTS: readonly PdfPeerText[] = [];

/** The collaborators holding one of `marks` (a page's), each with the mark; a name the page lacks places nobody. */
export function peerHoldsOn(
  peers: readonly PdfPresencePeer[],
  marks: readonly Mark[],
): readonly PdfPeerHold[] {
  const holds = peers.flatMap((peer) => {
    const held = peer.place.held;
    if (held?.what !== 'mark') return [];
    const mark = marks.find((one) => one.id === held.name);
    return mark ? [{ id: peer.id, name: peer.name, color: peer.color, mark }] : [];
  });
  return holds.length === 0 ? NO_HOLDS : holds;
}

/** The collaborators whose text selection is on the page named `page`. */
export function peerTextsOn(
  peers: readonly PdfPresencePeer[],
  page: string,
): readonly PdfPeerText[] {
  const texts = peers.flatMap((peer) => {
    const held = peer.place.held;
    return held?.what === 'text' && held.page === page
      ? [{ id: peer.id, name: peer.name, color: peer.color, first: held.first, last: held.last }]
      : [];
  });
  return texts.length === 0 ? NO_TEXTS : texts;
}
