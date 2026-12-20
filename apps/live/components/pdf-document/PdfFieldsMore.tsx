'use client';

// The Fields panel's More while fields are built (docs/specs/035-pdf-documents/building-fields.md "Detecting fields",
// "Tab order and calculation order"): Detect fields turns the panel to the blanks found, Calculation order to the
// order the calculated fields run in.
import { useState } from 'react';
import { ChevronDownIcon } from '@livedoc/ui';
import { OfficeMenuPanel } from '@/components/office/OfficeMenuPanel';
import { OfficePopup } from '@/components/office/OfficePopup';
import { noShortcuts, type OfficeActions, type OfficeEntry } from '@/lib/office/office-catalogue';

export const FIELDS_MORE_LABEL = 'More';
/** More's items, by id. */
export const FIELDS_DETECT = 'fields-detect';
export const FIELDS_CALCULATION_ORDER = 'fields-calculation-order';

const MORE: readonly OfficeEntry[] = [
  { kind: 'item', id: FIELDS_DETECT, label: 'Detect fields', level: 'edit', status: 'built' },
  {
    kind: 'item',
    id: FIELDS_CALCULATION_ORDER,
    label: 'Calculation order',
    level: 'edit',
    status: 'built',
  },
];

const MORE_BUTTON =
  'inline-flex h-row shrink-0 items-center gap-1 rounded-control px-2 text-body text-(--office-ink) outline-none touch-target-y hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus)';

export function PdfFieldsMore({ actions }: { actions: OfficeActions }) {
  const [at, setAt] = useState<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  return (
    <div className="flex justify-end px-1 pt-1">
      <button
        ref={setAt}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        data-pdf-fields-more=""
        onClick={() => setOpen((was) => !was)}
        className={MORE_BUTTON}
      >
        {FIELDS_MORE_LABEL}
        <ChevronDownIcon size={12} />
      </button>
      {open ? (
        <OfficePopup anchor={at}>
          <OfficeMenuPanel
            entries={MORE.filter((entry) => entry.kind === 'item' && entry.id in actions)}
            actions={actions}
            shortcutOf={noShortcuts}
            trigger={at}
            initialFocus="first"
            placement="popup"
            label={FIELDS_MORE_LABEL}
            onClose={() => setOpen(false)}
            onDone={() => setOpen(false)}
          />
        </OfficePopup>
      ) : null}
    </div>
  );
}
