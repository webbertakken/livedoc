'use client';

// Tools > Redact > Apply redactions' dialog (docs/specs/035-pdf-documents/redaction-and-protection.md "Applying"):
// "Checking the redactions…" while the engine applies them to the bake; then how many on how many pages, what a
// redacted copy is and that this PDF still holds what was redacted, what redacting this PDF does for good, how many
// remove more than was marked, the tick Also remove hidden information and the copies it never reaches, all read
// before the buttons: Cancel, where focus starts, Redact this PDF, and Make a redacted copy, the primary (fork F15).
import { useId, useState } from 'react';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import { REDACT_APPLY_COPY as COPY } from '@/lib/pdf-document/pdf-redactions-apply';
import type { PdfRedactionsApplying } from '@/lib/pdf-document/usePdfRedactionsApply';
import { PdfEditAnywayDialog } from './PdfEditAnywayDialog';
import { PAGES_OPTION, PAGES_RADIO } from './PdfPagesChoice';

const NOTE = 'text-supporting text-(--office-muted)';

function Choosing({ applying }: { applying: PdfRedactionsApplying }) {
  const tickId = useId();
  const [alsoHidden, setAlsoHidden] = useState(true);
  const { checked, phase, way, documentName } = applying;
  if (!checked) return null;
  const busy = phase === 'applying';
  return (
    <OfficeDialog
      helpArticle="pdfTools"
      open
      wide
      onClose={applying.cancel}
      title={COPY.title}
      cancelFirst
      primary={{
        label: busy && way === 'copy' ? COPY.applying : COPY.copy,
        onPress: () => applying.apply('copy', alsoHidden),
        disabled: busy,
      }}
      alternative={{
        label: busy && way === 'in-place' ? COPY.applying : COPY.inPlace,
        onPress: () => applying.apply('in-place', alsoHidden),
        disabled: busy,
      }}
    >
      <div className="grid gap-3" data-pdf-redact-apply="">
        <p className="text-body font-medium">{COPY.question(checked.applied, checked.pages)}</p>
        <p className="text-body">
          <span className="font-medium">{COPY.copy}: </span>
          {COPY.copyNote(documentName)}
        </p>
        <p className="text-body">
          <span className="font-medium">{COPY.inPlace}: </span>
          {COPY.inPlaceNote}
        </p>
        {checked.widened > 0 ? (
          <p className="text-body text-(--office-error)">{COPY.widened(checked.widened)}</p>
        ) : null}
        {checked.names > 0 ? <p className="text-body">{COPY.names(checked.names)}</p> : null}
        <label htmlFor={tickId} className={PAGES_OPTION}>
          <input
            id={tickId}
            type="checkbox"
            className={PAGES_RADIO}
            checked={alsoHidden}
            disabled={busy}
            onChange={(event) => setAlsoHidden(event.target.checked)}
          />
          {COPY.alsoHidden}
        </label>
        <p className={NOTE}>{COPY.copies}</p>
        {busy ? (
          <p role="status" className="sr-only">
            {COPY.applying}
          </p>
        ) : null}
      </div>
    </OfficeDialog>
  );
}

export function PdfRedactionsApplyDialog({ applying }: { applying: PdfRedactionsApplying }) {
  if (applying.invalidating)
    return (
      <PdfEditAnywayDialog
        sentence={applying.invalidating}
        onEditAnyway={applying.editAnyway}
        onCancel={applying.keepSigned}
      />
    );
  if (applying.phase === 'checking')
    return (
      <OfficeDialog open onClose={applying.cancel} title={COPY.title}>
        <p role="status" className="text-body">
          {COPY.checking}
        </p>
      </OfficeDialog>
    );
  if (applying.phase === null) return null;
  return <Choosing applying={applying} />;
}
