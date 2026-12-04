// Text typed in the item panel and not yet saved (docs/specs/026-plan/plan-board.md "Open an item"): each field notes
// what it holds unsent, so when someone else trashes or deletes the open card it is kept on the notice, never sent to
// the gone card and never dropped silently.
import { createContext, useContext, useEffect } from 'react';

export type UnsentText = { label: string; text: string };

export type UnsentTexts = {
  // What a field holds unsent now; null (or blank) once it is sent or emptied.
  note: (key: string, label: string, text: string | null) => void;
  // Every field's unsent text, in the order first typed; the panel is then discarded, so nothing is sent to it.
  take: () => UnsentText[];
  discarded: () => boolean;
  // A card opened: a fresh panel, nothing unsent.
  reset: () => void;
};

export function createUnsentTexts(): UnsentTexts {
  const byKey = new Map<string, UnsentText>();
  let gone = false;
  return {
    note: (key, label, text) => {
      if (text === null || !text.trim()) byKey.delete(key);
      else byKey.set(key, { label, text });
    },
    take: () => {
      gone = true;
      const texts = [...byKey.values()];
      byKey.clear();
      return texts;
    },
    discarded: () => gone,
    reset: () => {
      gone = false;
      byKey.clear();
    },
  };
}

// The text Copy puts on the clipboard: one piece as it is, many each under its field's name.
export function unsentClipboardText(texts: readonly UnsentText[]): string {
  if (texts.length === 1) return texts[0]!.text;
  return texts.map((t) => `${t.label}:\n${t.text}`).join('\n\n');
}

// The open panel's notes, from PlanSheetsHost; null outside it (a panel in a test, or none open).
export const UnsentTextsContext = createContext<UnsentTexts | null>(null);

export const useUnsentTexts = () => useContext(UnsentTextsContext);

// A field whose unsent text is its state (a new label, a checklist row, a comment being written).
export function useUnsentText(key: string, label: string, text: string): void {
  const unsent = useUnsentTexts();
  useEffect(() => {
    unsent?.note(key, label, text);
  }, [unsent, key, label, text]);
  useEffect(() => () => unsent?.note(key, label, null), [unsent, key, label]);
}
