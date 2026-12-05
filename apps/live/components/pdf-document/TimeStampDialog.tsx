'use client';

// Add a time stamp (docs/specs/035-pdf-documents/signing.md "A time stamp alone", "Its dialog"): what a time stamp from
// the host's authority proves, what it will cover, and Add time stamp, "Adding…" meanwhile; a refusal is said as an
// alert and the dialog stays. What it decides is usePdfTimeStamping's.
import { OfficeDialog } from '@/components/office/OfficeDialog';
import { timeStampProves } from '@/lib/pdf-document/certificate-signing-copy';
import type { PdfTimeStamping } from '@/lib/pdf-document/usePdfTimeStamping';
import { SigningCoverList } from './SigningCoverList';

export const TIME_STAMP_TITLE = 'Add a time stamp';
export const ADDING_COPY = 'Adding…';

export function TimeStampDialog({ stamping }: { stamping: PdfTimeStamping }) {
  const { busy } = stamping;
  return (
    <OfficeDialog
      open={stamping.open}
      onClose={stamping.cancel}
      title={TIME_STAMP_TITLE}
      primary={{
        label: busy ? ADDING_COPY : 'Add time stamp',
        onPress: stamping.add,
        disabled: busy,
      }}
    >
      <div className="flex min-w-0 flex-col gap-4">
        <p className="text-body">{timeStampProves(stamping.authority)}</p>
        {stamping.cover ? <SigningCoverList cover={stamping.cover} /> : null}
        {stamping.problem ? (
          <p role="alert" className="text-body text-(--office-error)">
            {stamping.problem}
          </p>
        ) : null}
      </div>
    </OfficeDialog>
  );
}
