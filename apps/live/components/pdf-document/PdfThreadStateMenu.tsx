'use client';

// A PDF thread's review state on its card (docs/specs/035-pdf-documents/comments.md "Threads": Review state): a chip
// naming its latest state where it is not None, and for whoever comments a State button whose menu gives one of the
// five, the latest checked. A press inside it never selects the card under it.
import { useState } from 'react';
import { ChevronDownIcon, HoverCard } from '@livedoc/ui';
import {
  PDF_REVIEW_STATES,
  PdfThreadStates,
  type PdfReviewState,
  type PdfThreadState,
} from '@livedoc/pdf-documents';
import { noShortcuts, type OfficeActions, type OfficeEntry } from '@/lib/office/office-catalogue';
import { OfficeMenuPanel } from '@/components/office/OfficeMenuPanel';
import { OfficePopup } from '@/components/office/OfficePopup';

const itemId = (state: PdfReviewState) => `pdf-thread-state-${state}`;

const ENTRIES: readonly OfficeEntry[] = PDF_REVIEW_STATES.map((state) => ({
  kind: 'item',
  id: itemId(state),
  label: state,
  level: 'participate',
  status: 'built',
  checkable: 'radio',
}));

const STATE_BUTTON =
  'touch-target inline-flex h-row cursor-pointer items-center gap-1 rounded-control px-2 text-supporting text-slate-600 outline-none transition hover:bg-slate-100 hover:text-slate-900 focus-visible:ring-2 focus-visible:ring-(--office-focus) dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white';

export function PdfThreadStateMenu({
  states,
  onGive,
}: {
  /** The thread's states, oldest first. */
  states: readonly PdfThreadState[];
  /** Gives the thread a state; absent where it may not be given one here (a reader, a thread only the file holds). */
  onGive?: (state: PdfReviewState) => void;
}) {
  const [trigger, setTrigger] = useState<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const latest = PdfThreadStates.latest(states)?.state;
  const actions: OfficeActions = Object.fromEntries(
    PDF_REVIEW_STATES.map((state) => [
      itemId(state),
      { run: () => onGive?.(state), checked: latest === state },
    ]),
  );
  return (
    <span className="inline-flex items-center gap-1" onClick={(event) => event.stopPropagation()}>
      {latest && latest !== 'None' ? (
        <span
          data-pdf-thread-state={latest}
          className="inline-flex h-chip items-center rounded-full bg-slate-100 px-2 text-supporting text-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          <span className="sr-only">State: </span>
          {latest}
        </span>
      ) : null}
      {onGive ? (
        <HoverCard title="State" description="Accepted, Rejected, Cancelled, Completed or None">
          <button
            ref={setTrigger}
            type="button"
            aria-label="State"
            aria-haspopup="menu"
            aria-expanded={open}
            onClick={() => setOpen((was) => !was)}
            className={STATE_BUTTON}
          >
            State
            <ChevronDownIcon size={12} />
          </button>
        </HoverCard>
      ) : null}
      {open ? (
        <OfficePopup anchor={trigger}>
          <OfficeMenuPanel
            entries={ENTRIES}
            actions={actions}
            shortcutOf={noShortcuts}
            trigger={trigger}
            initialFocus="first"
            placement="popup"
            label="State"
            onClose={() => setOpen(false)}
            onDone={() => setOpen(false)}
          />
        </OfficePopup>
      ) : null}
    </span>
  );
}
