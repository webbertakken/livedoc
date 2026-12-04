'use client';

// Tools > Flatten's question (docs/specs/035-pdf-documents/document-tools.md "Flattening"): asked first, since only
// version history brings flattened marks and fields back. Pages as Print asks them, "Only what prints" off, the line
// saying what follows, and Flatten; while it flattens the primary says "Flattening…" and waits.
import { useId, useState } from 'react';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import { FLATTEN_TITLES, FLATTEN_WARNING, FLATTENING_COPY } from '@/lib/pdf-document/pdf-flatten';
import type { PdfFlattening } from '@/lib/pdf-document/usePdfFlatten';
import { PAGES_OPTION, PAGES_RADIO, PdfPagesChoice, usePagesChoice } from './PdfPagesChoice';

export function PdfFlattenDialog({
  flattening,
  count,
  current,
}: {
  flattening: PdfFlattening;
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
      <p className="mt-3 text-body text-(--office-muted)">{FLATTEN_WARNING}</p>
    </OfficeDialog>
  );
}
