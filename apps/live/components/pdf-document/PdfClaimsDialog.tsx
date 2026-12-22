'use client';

// The conformance notice's Learn more (docs/specs/035-pdf-documents/saving.md "Conformance claims"): the shell's dialog
// saying what each standard the file claims is for, and why a changed file no longer claims it.
import { OfficeDialog } from '@/components/office/OfficeDialog';
import { PDF_CLAIMS_COPY, claimedStandards } from '@/lib/pdf-document/pdf-notices';

export function PdfClaimsDialog({
  claims,
  onClose,
}: {
  claims: readonly string[];
  onClose: () => void;
}) {
  return (
    <OfficeDialog open onClose={onClose} title={PDF_CLAIMS_COPY.title}>
      {claimedStandards(claims).map((purpose) => (
        <p key={purpose} className="mb-2 text-body">
          {purpose}
        </p>
      ))}
      <p className="text-body">{PDF_CLAIMS_COPY.removed}</p>
      <p className="mt-2 text-body">{PDF_CLAIMS_COPY.unchanged}</p>
    </OfficeDialog>
  );
}
