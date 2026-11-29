// A spreadsheet's versions changed (docs/specs/029-sheets/sheet-store.md "The history's api"): the room's
// `sheet-versions` op, heard by the document's room connection and passed to whatever Version history panel is open, so
// it reads the list again. One document is open a page, so the signal is the page's.
type Listener = () => void;

const listeners = new Set<Listener>();

export const sheetVersionsSignal = {
  /** The room said the versions changed. */
  emit(): void {
    for (const listener of [...listeners]) listener();
  },
  /** Hears each change until the answer is called. */
  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
} as const;
