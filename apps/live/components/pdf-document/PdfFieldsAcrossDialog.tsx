'use client';

// Duplicate across pages' dialog (docs/specs/035-pdf-documents/building-fields.md "Arranging fields": Across pages):
// Pages, All or a range typed as Print asks, and Same field on every page, ticked at first; Duplicate makes the
// copies. A range that is none is said under its field, a refusal of the copies under the tick.
import { useId, useState } from 'react';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import {
  PdfFieldsAcrossCopy,
  type PdfFieldsAcross,
} from '@/lib/pdf-document/usePdfFieldsAcrossPages';
import { PAGES_OPTION, PAGES_RADIO, PdfPagesChoice, usePagesChoice } from './PdfPagesChoice';

export function PdfFieldsAcrossDialog({ across }: { across: PdfFieldsAcross }) {
  return across.asking ? <AcrossDialog across={across} /> : null;
}

function AcrossDialog({ across }: { across: PdfFieldsAcross }) {
  const id = useId();
  const pages = usePagesChoice(across.count, across.current, across.labels);
  const [joined, setJoined] = useState(true);
  const [problem, setProblem] = useState<string | null>(null);
  const duplicate = () => {
    const chosen = pages.chosen();
    if (chosen === undefined) return;
    setProblem(across.make({ pages: chosen, joined }));
  };

  return (
    <OfficeDialog
      open
      onClose={across.cancel}
      title={PdfFieldsAcrossCopy.title}
      primary={{ label: PdfFieldsAcrossCopy.action, onPress: duplicate }}
    >
      <PdfPagesChoice choice={pages} rangeLabel={PdfFieldsAcrossCopy.pages} withCurrent={false} />
      <label htmlFor={`${id}-joined`} className={`${PAGES_OPTION} mt-3`}>
        <input
          id={`${id}-joined`}
          type="checkbox"
          className={PAGES_RADIO}
          checked={joined}
          onChange={(event) => {
            setJoined(event.target.checked);
            setProblem(null);
          }}
        />
        {PdfFieldsAcrossCopy.joined}
      </label>
      {problem ? (
        <p role="alert" className="mt-3 text-body text-(--office-error)">
          {problem}
        </p>
      ) : null}
    </OfficeDialog>
  );
}
