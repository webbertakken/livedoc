'use client';

import { HoverCard } from '@livedoc/ui';
import { RemarkableSourceIcon } from '@/components/dialogs/import-source-icons';

// A document made from a reMarkable notebook (docs/specs/020-import-export/remarkable-import.md "Notebook origin", R7,
// R26, R27): the import's glyph beside the document's name, its hover card the info line. `syncedAt` is when the api
// last wrote the origin.

const SOURCE = 'From reMarkable';

/** "Last synced 3 Dec 2026": the day of the last sync, in the reader's calendar. */
export function notebookSyncLine(syncedAt: number): string {
  const day = new Date(syncedAt).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  return `Last synced ${day}`;
}

export function NotebookSyncMark({ syncedAt }: { syncedAt: number }) {
  const line = notebookSyncLine(syncedAt);
  return (
    <HoverCard title={SOURCE} description={`${line}.`} className="shrink-0">
      {/* Focusable, so a keyboard reaches the card a pointer hovers open. */}
      <span
        role="img"
        tabIndex={0}
        aria-label={`${SOURCE}, ${line.charAt(0).toLowerCase()}${line.slice(1)}`}
        data-notebook-sync=""
        className="inline-flex h-6 w-6 items-center justify-center rounded-control outline-none focus-visible:ring-2 focus-visible:ring-brand-500 [&>svg]:h-4 [&>svg]:w-4"
      >
        <RemarkableSourceIcon />
      </span>
    </HoverCard>
  );
}
