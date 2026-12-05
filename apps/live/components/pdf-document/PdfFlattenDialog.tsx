'use client';

// Tools > Flatten's question (docs/specs/035-pdf-documents/document-tools.md "Flattening"): asked first, since only
// version history brings flattened marks and fields back. Pages as Print asks them, "Only what prints" off, the line
// saying what follows, and Flatten; while it flattens the primary says "Flattening…" and waits. On a signed file,
// Editing's question first (signing.md "Changes after a signature"): what it invalidates, Edit anyway and Cancel.
import { useId, useState } from 'react';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import { EDIT_ANYWAY_COPY } from '@/lib/pdf-document/pdf-edit-anyway';
import { FLATTEN_TITLES, FLATTENING_COPY } from '@/lib/pdf-document/pdf-flatten';
import type { PdfFlattening } from '@/lib/pdf-document/usePdfFlatten';
import { PAGES_OPTION, PAGES_RADIO, PdfPagesChoice, usePagesChoice } from './PdfPagesChoice';

export function PdfFlattenDialog({
  flattening,
  count,
  current,
  warning,
}: {
  flattening: PdfFlattening;
  // What follows a flattening where the PDF is: version history in the room, none in This Browser.
  warning: string;
  // The pages in the file, and the one in view, by its index.
  count: number;
  current: number;
}) {
  const tick = useId();
  const pages = usePagesChoice(count, current);
  const [onlyPrinting, setOnlyPrinting] = useState(false);
  const { asking, busy } = flattening;
  const flatten = () => {
    const chosen = pages.chosen();
    if (chosen === undefined) return;
    flattening.flatten({ ...(chosen ? { pages: chosen } : {}), onlyPrinting });
  };
  if (flattening.invalidating)
    return (
      <OfficeDialog
        open
        onClose={flattening.keepSigned}
        title={EDIT_ANYWAY_COPY.title}
        primary={{ label: EDIT_ANYWAY_COPY.action, onPress: flattening.editAnyway }}
      >
        <p className="text-body">{flattening.invalidating}</p>
      </OfficeDialog>
    );
  return (
    <OfficeDialog
      open={asking !== null}
      onClose={flattening.cancel}
      title={asking ? FLATTEN_TITLES[asking] : ''}
      primary={{ label: busy ? FLATTENING_COPY : 'Flatten', onPress: flatten, disabled: busy }}
    >
      <PdfPagesChoice choice={pages} rangeLabel="Pages to flatten" />
      <label htmlFor={tick} className={`${PAGES_OPTION} mt-3`}>
        <input
          id={tick}
          type="checkbox"
          className={PAGES_RADIO}
          checked={onlyPrinting}
          onChange={(event) => setOnlyPrinting(event.target.checked)}
        />
        Only what prints
      </label>
      <p className="mt-3 text-body text-(--office-muted)">{warning}</p>
    </OfficeDialog>
  );
}
