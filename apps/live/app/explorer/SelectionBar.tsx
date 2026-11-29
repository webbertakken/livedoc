'use client';

// The selection bar (docs/specs/013-workspace/explorer-selection.md "Acting on the selection"): with more than one
// document selected it stands where the filter row does: how many, Move to…, Move to Trash, and Clear. An action the
// person may not take on every selected document is disabled, and says why: aria-disabled, so it stays reachable.
// Its code loads with the first selection of two (ExplorerPane), off the Explorer's first load.

/** (default) Why a selection holding a document shared with the person can be neither moved nor deleted. */
export const SHARED_IN_SELECTION = "Documents shared with you can't be moved or deleted.";

const BUTTON =
  'inline-flex min-h-row items-center rounded-control px-2 text-supporting text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-brand-600 aria-disabled:cursor-not-allowed aria-disabled:opacity-60 aria-disabled:hover:bg-transparent pointer-coarse:min-h-11 dark:text-slate-200 dark:hover:bg-slate-700 dark:focus-visible:outline-brand-400';

export function SelectionBar({
  count,
  sharedInSelection,
  onMove,
  onTrash,
  onClear,
}: {
  count: number;
  /** Whether a document shared with the person is selected: then neither action may be taken. */
  sharedInSelection: boolean;
  onMove: (anchor: HTMLElement) => void;
  onTrash: () => void;
  onClear: () => void;
}) {
  const blocked = sharedInSelection;
  return (
    <div
      role="toolbar"
      aria-label="Selection"
      className="mb-3 flex min-h-row flex-wrap items-center gap-2 rounded-surface border border-brand-200 bg-brand-50 px-3 py-1 dark:border-brand-500/40 dark:bg-brand-500/10"
    >
      {/* Read out as it changes, politely. */}
      <span aria-live="polite" className="mr-auto text-body text-slate-900 dark:text-slate-50">
        {count} selected
      </span>
      {blocked ? (
        <span
          id="explorer-selection-blocked"
          className="text-supporting text-slate-600 dark:text-slate-300"
        >
          {SHARED_IN_SELECTION}
        </span>
      ) : null}
      <button
        type="button"
        className={BUTTON}
        aria-disabled={blocked || undefined}
        aria-describedby={blocked ? 'explorer-selection-blocked' : undefined}
        onClick={(event) => {
          if (!blocked) onMove(event.currentTarget);
        }}
      >
        Move to…
      </button>
      <button
        type="button"
        className={BUTTON}
        aria-disabled={blocked || undefined}
        aria-describedby={blocked ? 'explorer-selection-blocked' : undefined}
        onClick={() => {
          if (!blocked) onTrash();
        }}
      >
        Move to Trash
      </button>
      <button type="button" className={BUTTON} onClick={onClear}>
        Clear
      </button>
    </div>
  );
}
