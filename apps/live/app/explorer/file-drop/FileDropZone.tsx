'use client';

// The drop zone over the main pane while files are dragged over the page (docs/specs/013-workspace/explorer-file-drop.md
// "While dragging"): where the files will land, or that this view takes none. It catches no pointer: the folder
// targets under it stay live.
import { FILES_NOT_HERE, useFileDrop } from './FileDropContext';

export const dropHint = (label: string) => `Drop files to add them to ${label}`;

export function FileDropZone() {
  const drop = useFileDrop();
  if (!drop?.dragging) return null;
  const label = drop.hovered ?? drop.pane?.label ?? null;
  const words = label ? dropHint(label) : FILES_NOT_HERE;
  return (
    <div
      data-testid="explorer-file-drop-zone"
      className={
        'pointer-events-none absolute inset-0 z-[var(--z-overlay)] flex items-start justify-center rounded-surface border-2 border-dashed pt-24 motion-safe:animate-fade-in ' +
        (label
          ? 'border-brand-500 bg-brand-50/70 dark:border-brand-400 dark:bg-brand-500/10'
          : 'border-slate-400 bg-slate-100/70 dark:border-slate-500 dark:bg-slate-800/70')
      }
    >
      <p
        role="status"
        aria-live="polite"
        className="rounded-control bg-white px-3 py-2 text-body text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-50"
      >
        {words}
      </p>
    </div>
  );
}
