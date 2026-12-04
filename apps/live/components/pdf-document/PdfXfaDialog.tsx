'use client';

// The XFA notice's Learn more (docs/specs/035-pdf-documents/fields.md "XFA"): the shell's dialog saying what XFA is,
// what LiveDoc shows of it, and, where the notice says filling removes the XFA data, why.
import { OfficeDialog } from '@/components/office/OfficeDialog';
import { PDF_XFA_COPY } from '@/lib/pdf-document/pdf-notices';

export function PdfXfaDialog({ filling, onClose }: { filling: boolean; onClose: () => void }) {
  return (
    <OfficeDialog open onClose={onClose} title={PDF_XFA_COPY.title}>
      <p className="text-body">{PDF_XFA_COPY.what}</p>
      <p className="mt-2 text-body">{PDF_XFA_COPY.shown}</p>
      {filling ? <p className="mt-2 text-body">{PDF_XFA_COPY.filled}</p> : null}
    </OfficeDialog>
  );
}
