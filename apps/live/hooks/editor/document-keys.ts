// The document's keys (docs/specs/006-document/kinds-outside-the-canvas.md "The editor's state"): undo, redo, search,
// Zen and the mode switch, the core's on every tab. The canvas's keys (hooks/canvas/editor-shortcut-keys.ts) listen
// only while a canvas tab shows, and while they do they take these keys too, in the canvas's order: the core's
// listener (useDocumentKeys) asks `canvasKeysListening()` and stands aside.

/** What the document's chords run: the history and the search panel, gated by the share role. */
export type DocumentChordDeps = {
  isReadOnly: boolean;
  participant?: boolean;
  undo: () => void;
  redo: () => void;
  onOpenSearch: () => void;
};

/** Runs a document chord (search, undo, redo) and claims the key; false for any other chord, or one the role may not
 *  run (a Viewer searches but never undoes). */
export function runDocumentChord(e: KeyboardEvent, live: DocumentChordDeps): boolean {
  const lower = e.key.toLowerCase();
  // Cmd/Ctrl+. and Cmd/Ctrl+K open the search panel (docs/specs/007-editor/command-palette.md): '.' rather than 'T',
  // which browsers keep for a new tab. Search only navigates, so every role has it.
  if (e.key === '.' || lower === 'k') {
    e.preventDefault();
    live.onOpenSearch();
    return true;
  }
  if (live.isReadOnly && !live.participant) return false;
  // Redo: Cmd-Shift-Z, Ctrl-Y, Ctrl-Shift-Z. A Participant undoes and redoes its own changes too
  // (docs/specs/013-workspace/share-roles.md); the room puts back any part it may not make.
  if (lower === 'y' || (lower === 'z' && e.shiftKey)) {
    e.preventDefault();
    live.redo();
    return true;
  }
  if (lower === 'z') {
    e.preventDefault();
    live.undo();
    return true;
  }
  return false;
}

// What a key does while a Plan board or view covers the canvas (docs/specs/026-plan/plan-board.md "Nothing under it
// moves"), and which keys are the document's: `run` leaves the canvas alone (undo, redo, search, zen, the mode switch,
// Escape) and is handled as usual; `swallow` is a canvas chord the browser would act on in its place (duplicate,
// select-all, lock, z-order, zoom), so it is prevented and does nothing; `ignore` is every other key, left to the
// browser and the board (copy and cut of the board's text included), never reaching the canvas.
type CoveredKeyRole = 'run' | 'swallow' | 'ignore';
export function coveredKeyRole(
  e: Pick<KeyboardEvent, 'key' | 'code' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey'>,
): CoveredKeyRole {
  const lower = e.key.toLowerCase();
  if (e.metaKey || e.ctrlKey) {
    if (lower === 'z' || lower === 'y' || lower === 'k' || e.key === '.') return 'run';
    if (
      lower === 'd' ||
      lower === 'a' ||
      (lower === 'l' && e.shiftKey) ||
      e.key === '=' ||
      e.key === '+' ||
      e.key === '-' ||
      e.key === '0' ||
      (e.shiftKey &&
        (e.code === 'BracketRight' || e.code === 'BracketLeft' || '[]{}'.includes(e.key)))
    )
      return 'swallow';
    return 'ignore';
  }
  if (e.key === 'Escape') return 'run';
  if (lower === 'z' && !e.shiftKey && !e.altKey) return 'run';
  if (lower === 'd' && e.shiftKey && !e.altKey) return 'run';
  return 'ignore';
}

// How many canvas key listeners are live: one while a canvas tab shows, none on a surface or before the canvas's
// state mounts. A count, not a flag, so a listener re-attaching (its effect re-run) never leaves the other's claim off.
let canvasKeyListeners = 0;

/** Claims the keyboard for the canvas's keys while they listen; call the release when they stop. */
export function claimCanvasKeys(): () => void {
  canvasKeyListeners += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    canvasKeyListeners -= 1;
  };
}

/** Whether the canvas's keys listen now, taking the document's keys with them. */
export function canvasKeysListening(): boolean {
  return canvasKeyListeners > 0;
}
