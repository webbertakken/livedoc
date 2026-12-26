// What we picked on an estimate card before its reveal (docs/specs/012-collaboration/estimate-card.md "Who holds a
// pick"). The document says only that we picked, so our own page remembers what, for this page's session: after a
// refresh our card is still the lifted one.
import { OWN_PICKS_KEY } from './account-keepings';
import { responseOf, SEALED_PICK, type ShapeElement } from '@livedoc/document';

// Cards of one sitting; the oldest goes first.
const KEPT_MAX = 100;

type Kept = [card: string, value: string][];

const cardOf = (el: Pick<ShapeElement, 'id' | 'collabRound'>) => `${el.id} ${el.collabRound ?? ''}`;

function kept(): Kept {
  try {
    const read: unknown = JSON.parse(sessionStorage.getItem(OWN_PICKS_KEY) ?? '[]');
    return Array.isArray(read) ? (read as Kept) : [];
  } catch {
    return [];
  }
}

export function rememberOwnPick(el: ShapeElement, value: string): void {
  const card = cardOf(el);
  const others = kept().filter(([of]) => of !== card);
  try {
    sessionStorage.setItem(
      OWN_PICKS_KEY,
      JSON.stringify([...others, [card, value]].slice(-KEPT_MAX)),
    );
  } catch {
    // No storage: after a refresh the card shows that we picked, not what.
  }
}

/** Our own pick: as the document has it, else as this page remembers it, else none. */
export function ownPickOf(el: ShapeElement, selfKey: string): string | undefined {
  const said = responseOf(el.responses, selfKey);
  if (said !== SEALED_PICK) return said;
  return kept().find(([card]) => card === cardOf(el))?.[1];
}
