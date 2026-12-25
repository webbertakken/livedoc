// A pick on an estimate card before its reveal (docs/specs/012-collaboration/estimate-card.md "Who holds a pick"): the
// document's store and its room keep what was picked, and whatever leaves them says only that somebody did. What is
// held, what stands in for it and how a save gives it back are decided here, for the room, the reads and the copies.
//
// A LEAF module (types only), for the module-cycle reason in responses.ts.

import type { Element, ShapeElement } from './index';
import type { ParticipantResponse } from './responses';

/** A held pick's value outside the store: its person has picked, and nobody is told what. */
export const SEALED_PICK = '';

type Picks = Record<string, { value: string | null; at: number }>;
/** What the room's ledger has of a card: each person's latest pick (null: withdrawn) in its round. */
export type HeldPicks = { round?: string; responses?: Picks };

const isEstimate = (el: Element): el is ShapeElement =>
  el.type === 'shape' && el.shape === 'estimate';

/** The element as it may leave the store: each pick of a card not revealed sealed. */
export function withPicksSealed(el: Element): Element {
  if (!isEstimate(el) || el.responsesRevealed === true) return el;
  if (!el.responses?.some((r) => r.value !== SEALED_PICK)) return el;
  return { ...el, responses: el.responses.map((r) => ({ ...r, value: SEALED_PICK })) };
}

/** The elements a page saves, with the picks it was never told given back from what is stored and what the room holds. */
export function withPicksGivenBack(
  elements: Element[],
  stored: readonly Element[],
  held: Readonly<Record<string, HeldPicks>> = {},
): Element[] {
  let changed = false;
  const next = elements.map((el) => {
    if (!isEstimate(el) || !el.responses?.some((r) => r.value === SEALED_PICK)) return el;
    const before = stored.find((s) => s.id === el.id);
    const known = knownPicks(el, before, held[el.id]);
    changed = true;
    return {
      ...el,
      responses: el.responses.map((r) =>
        r.value === SEALED_PICK ? (known.get(r.participantId) ?? r) : r,
      ),
    };
  });
  return changed ? next : elements;
}

/** Every pick of the card's round that is known, by person: the room's word over the stored one, being the later. */
export function knownPicks(
  card: Pick<ShapeElement, 'collabRound'>,
  stored: Element | undefined,
  held: HeldPicks | undefined,
): Map<string, ParticipantResponse> {
  const known = new Map<string, ParticipantResponse>();
  if (stored && isEstimate(stored) && stored.collabRound === card.collabRound)
    for (const r of stored.responses ?? [])
      if (r.value !== SEALED_PICK) known.set(r.participantId, r);
  if (held && held.round === card.collabRound)
    for (const [participantId, { value, at }] of Object.entries(held.responses ?? {})) {
      if (value === null) known.delete(participantId);
      else if (value !== SEALED_PICK) known.set(participantId, { participantId, value, at });
    }
  return known;
}

/**
 * The elements as somebody who may not open them copies them (docs/specs/012-collaboration/idea-box.md "In a copy"):
 * in their copy they are the owner, who may open the box and turn the cards up. Without the ideas of a closed box and
 * without the picks of a card not revealed.
 */
export function withoutWhatIsClosed(elements: Element[]): Element[] {
  return elements.map((el) => {
    if (el.type !== 'shape') return el;
    if (el.shape === 'estimate' && el.responsesRevealed !== true && el.responses) {
      const { responses: _picks, ...card } = el;
      return card;
    }
    if (el.shape === 'idea-box' && el.ideasRevealed !== true && el.ideaCards) {
      const { ideaCards: _cards, ideaCardIds: _ids, ...box } = el;
      return box;
    }
    return el;
  });
}
