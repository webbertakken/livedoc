'use client';

// The open card trashed or deleted by someone else (docs/specs/026-plan/plan-board.md "Open an item"): the panel closes
// at once, so this person's hold on the card goes with it, and a notice names who did it, keeping any unsaved text.
// Only a card seen open and live closes so: one opened while already in the Trash, or before the items load, stays.
import { useEffect, useLayoutEffect, useRef } from 'react';
import { isTrashed, type Item } from '@livedoc/items';
import { goneCardOf, openCardGoneMessage } from '@/components/plan/open-card-gone';
import { unsentClipboardText, type UnsentTexts } from '@/components/plan/unsent-text';
import { debugLog } from '@/lib/debug-log';

export type OpenCardGoneNotice = { message: string; unsentText: string | null };

export function useOpenCardGone(opts: {
  openItemId: string | null;
  items: ReadonlyMap<string, Item>;
  selfId: string | null;
  unsent: UnsentTexts;
  close: () => void;
  notice: (notice: OpenCardGoneNotice) => void;
}): void {
  const { openItemId, items, selfId, unsent, close, notice } = opts;
  // The open card as last seen live (in the store, out of the Trash).
  const live = useRef<Item | null>(null);
  // Before paint, so the panel never shows a card that is gone.
  useLayoutEffect(() => {
    if (!openItemId) {
      live.current = null;
      return;
    }
    const item = items.get(openItemId);
    if (item && !isTrashed(item)) {
      live.current = item;
      return;
    }
    const last = live.current;
    if (!last || last.id !== openItemId) return;
    live.current = null;
    const texts = unsent.take();
    const gone = goneCardOf(item ?? last, !item);
    debugLog('[plan] open-card.gone', { trashed: gone.trashed, unsent: texts.length });
    close();
    notice({
      message: openCardGoneMessage(gone, selfId, texts.length > 0),
      unsentText: texts.length ? unsentClipboardText(texts) : null,
    });
  }, [openItemId, items, selfId, unsent, close, notice]);
  // A card opened (or none): a fresh panel, nothing unsent and nothing discarded.
  useEffect(() => unsent.reset(), [openItemId, unsent]);
}
