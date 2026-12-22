// One person's undo on a PDF document (docs/specs/035-pdf-documents/live-editing-and-storage.md "Undo"): their own
// changes only, newest first, on one timeline across the editing modes. It is Yjs's own undo over every root of the
// live changes but `stored`, tracking the origin a person's change is made with: another person's change is never
// taken back or written over, and a step with nothing of its own left is passed over. One act is one step; what is
// typed within PDF_UNDO_GROUP_MS is one too. Each step remembers where it was made and what was selected as it began,
// and hands both back when it returns, so the page and the selection go back where the change was made.
import * as Y from 'yjs';
import { PDF_UNDO_GROUP_MS, PdfLiveChanges, type PageName } from '@livedoc/pdf-documents';

/** The origin a person's own change is made with. */
export const PDF_LOCAL_ORIGIN = 'pdf-local';

/** Where a step was made. */
export type PdfUndoPlace = { readonly page: PageName };

/**
 * Puts a selection back, finding a page's index by its name in the pages as they now are (-1 where it is not shown):
 * a selection is kept by page name, as a step taken back may move the pages it was on.
 */
export type PdfSelectionBack = (indexOf: (page: PageName) => number) => void;

/** Reads what one surface has selected now, and answers how to put it back; nothing selected puts back nothing. */
export type PdfSelectionKeeper = () => PdfSelectionBack;

/** A step left open: every change made until it closes is one step, however long it takes. */
export type PdfOpenStep = {
  /** The step ends here; what follows groups by the group's time again. */
  close: () => void;
  /** The step ends and leaves no step: what it changed netted out (a box typed in and emptied again). */
  discard: () => void;
};

export type PdfUndoState = {
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  /** The stored file was replaced, ending the steps before: a dimmed Undo says they are in version history. */
  readonly replaced: boolean;
};

/** What a dimmed Undo says once a replacement of the stored file has ended the steps before it. */
export const PDF_UNDO_REPLACED_HINT = 'Changes before this point are in version history.';

export type PdfUndo = {
  /** Makes what `act` changes one step of its own, made at `place`; answers what `act` does. */
  step: <Made>(place: PdfUndoPlace, act: () => Made) => Made;
  /** Opens a step made at `place`, closing one already open (live-editing-and-storage.md "A mark as it is made"). */
  open: (place: PdfUndoPlace) => PdfOpenStep;
  undo: () => void;
  redo: () => void;
  /** Whether there is a step to take back, and one to make again; the same object until either changes. */
  get: () => PdfUndoState;
  subscribe: (listener: () => void) => () => void;
  /** Listen for a step taken back or made again, with where it was made and how to put back what was selected. */
  onReturn: (listener: (place: PdfUndoPlace, selection: PdfSelectionBack) => void) => () => void;
  /** A surface's selection, read as each step begins; answers how to stop. */
  keep: (keeper: PdfSelectionKeeper) => () => void;
  /** Stop watching the live changes; the steps go. */
  destroy: () => void;
};

/** The clock the group's time is read on; a test moves its own. */
export type PdfUndoClock = () => number;

const PLACE = 'place';
const SELECTION = 'selection';
const NO_SELECTION: PdfSelectionBack = () => {};

/**
 * The undo of the person whose changes to `doc` are made with PDF_LOCAL_ORIGIN.
 * Two changes made outside a step within PDF_UNDO_GROUP_MS of each other on `now` are one step.
 * `replaced`: it follows a replacement of the stored file, which ended the steps before it.
 */
export function pdfUndo(
  doc: Y.Doc,
  { now = Date.now, replaced = false }: { now?: PdfUndoClock; replaced?: boolean } = {},
): PdfUndo {
  // Yjs's own grouping reads a clock taken as its module loaded, which no test can move: it never groups by time
  // itself, and the person's changes are cut into steps here, before each is made.
  const manager = new Y.UndoManager(PdfLiveChanges.undoScope(doc), {
    trackedOrigins: new Set([PDF_LOCAL_ORIGIN]),
    captureTimeout: Number.POSITIVE_INFINITY,
  });
  let lastChangeAt = Number.NEGATIVE_INFINITY;
  const cutByTime = (transaction: Y.Transaction) => {
    if (transaction.origin !== PDF_LOCAL_ORIGIN) return;
    const at = now();
    if (!opened && at - lastChangeAt >= PDF_UNDO_GROUP_MS) manager.stopCapturing();
    lastChangeAt = at;
  };
  doc.on('beforeTransaction', cutByTime);
  const listeners = new Set<() => void>();
  const returns = new Set<(place: PdfUndoPlace, selection: PdfSelectionBack) => void>();
  const keepers = new Set<PdfSelectionKeeper>();
  let state: PdfUndoState = { canUndo: false, canRedo: false, replaced };
  // The place of the step being made, while `step` runs, and what was selected as it began.
  let placing: PdfUndoPlace | null = null;
  let selecting: PdfSelectionBack = NO_SELECTION;
  const begin = (place: PdfUndoPlace) => {
    placing = place;
    const backs = [...keepers].map((keeper) => keeper());
    selecting = (indexOf) => {
      for (const back of backs) back(indexOf);
    };
  };
  const end = () => {
    placing = null;
    selecting = NO_SELECTION;
  };
  // The step left open, and whether it has made a step on the stack yet.
  let opened: { made: boolean } | null = null;

  const changed = () => {
    const canUndo = manager.undoStack.length > 0;
    const canRedo = manager.redoStack.length > 0;
    if (canUndo === state.canUndo && canRedo === state.canRedo) return;
    state = { canUndo, canRedo, replaced };
    for (const listener of [...listeners]) listener();
  };
  manager.on('stack-item-added', ({ stackItem }) => {
    if (placing) {
      stackItem.meta.set(PLACE, placing);
      stackItem.meta.set(SELECTION, selecting);
    }
    if (opened) opened.made = true;
    changed();
  });
  manager.on('stack-item-popped', ({ stackItem, type }) => {
    const place = stackItem.meta.get(PLACE) as PdfUndoPlace | undefined;
    if (place) {
      // The step that takes this one back, or makes it again, was made at the same place, with the same selection.
      const selection =
        (stackItem.meta.get(SELECTION) as PdfSelectionBack | undefined) ?? NO_SELECTION;
      const opposite = (type === 'undo' ? manager.redoStack : manager.undoStack).at(-1);
      opposite?.meta.set(PLACE, place);
      opposite?.meta.set(SELECTION, selection);
      for (const listener of [...returns]) listener(place, selection);
    }
    changed();
  });
  manager.on('stack-cleared', changed);

  return {
    step: (place, act) => {
      manager.stopCapturing();
      begin(place);
      try {
        return act();
      } finally {
        end();
        manager.stopCapturing();
      }
    },
    open: (place) => {
      manager.stopCapturing();
      const own = { made: false };
      opened = own;
      begin(place);
      const shut = () => {
        if (opened !== own) return false;
        opened = null;
        end();
        manager.stopCapturing();
        return true;
      };
      return {
        close: () => void shut(),
        discard: () => {
          if (!shut() || !own.made) return;
          manager.undoStack.pop();
          changed();
        },
      };
    },
    undo: () => void manager.undo(),
    redo: () => void manager.redo(),
    get: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    onReturn: (listener) => {
      returns.add(listener);
      return () => returns.delete(listener);
    },
    keep: (keeper) => {
      keepers.add(keeper);
      return () => keepers.delete(keeper);
    },
    destroy: () => {
      doc.off('beforeTransaction', cutByTime);
      manager.destroy();
      listeners.clear();
      returns.clear();
      keepers.clear();
    },
  };
}
