// The Text box tool (docs/specs/035-pdf-documents/editing-text.md "Boxes as objects": The Text box tool): whether it
// is in hand, so the toolbar and Insert > Text box, which take it, and the pages, where a drag adds a box with it,
// agree though they live apart. Pure: a value and its listeners.

export type PdfTextBoxTool = {
  readonly inHand: () => boolean;
  /** Taken in hand, or put down. */
  readonly set: (inHand: boolean) => void;
  readonly subscribe: (listener: () => void) => () => void;
};

export const PdfTextBoxTool = {
  create: (): PdfTextBoxTool => {
    let held = false;
    const listeners = new Set<() => void>();
    return {
      inHand: () => held,
      set: (next) => {
        if (next === held) return;
        held = next;
        for (const listener of [...listeners]) listener();
      },
      subscribe: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
  },
} as const;
