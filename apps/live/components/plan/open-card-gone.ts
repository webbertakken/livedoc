// The notice when someone else trashes or deletes the open card (docs/specs/026-plan/plan-board.md "Open an item"):
// it names who did it as the card names its last editor, and says when unsaved text is kept.
import { isTrashed, type Item, type ItemPerson } from '@livedoc/items';

// The card as last seen open: its key, who last changed it (null when it left the store, which names no one), and
// whether it went to the Trash.
export type GoneCard = { key: number; by: ItemPerson | null; trashed: boolean };

export const goneCardOf = (item: Item, removed = false): GoneCard =>
  removed || !isTrashed(item)
    ? { key: item.key, by: null, trashed: false }
    : { key: item.key, by: item.updatedBy, trashed: true };

// A person's name in the notice, cut so the message stays one toast line.
const NAME_MAX = 30;
const shortName = (name: string) => {
  const chars = Array.from(name.replace(/\s+/g, ' ').trim());
  return chars.length > NAME_MAX
    ? `${chars
        .slice(0, NAME_MAX - 1)
        .join('')
        .trimEnd()}…`
    : chars.join('');
};

export function openCardGoneMessage(gone: GoneCard, selfId: string | null, kept: boolean): string {
  const card = `#${gone.key}`;
  const said = !gone.trashed
    ? `${card} was deleted.`
    : gone.by && gone.by.id !== selfId && gone.by.name.trim()
      ? `${shortName(gone.by.name)} moved ${card} to the Trash.`
      : `${card} was moved to the Trash.`;
  return kept ? `${said} Your unsaved text is kept.` : said;
}
