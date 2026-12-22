'use client';

// The notice bar's notices about a PDF's file (docs/specs/035-pdf-documents/reading-surface.md "Notices";
// opening.md "Damaged files", "Passwords"): one bar, showing the first notice not dismissed in the table's order;
// dismissing one shows the next, for this open. Each notice's action opens its dialog: a repaired file's Details,
// the permissions password, a conformance claim's and an XFA form's Learn more; the no-fields notice's takes the Text tool and goes (fields.md "A
// PDF with no fields"); the signed notice's opens the Signatures panel (signing.md "The signatures panel").
import { useState } from 'react';
import type { PdfPermissions } from '@livedoc/pdf-documents';
import { pdfFileNotices, type PdfFileNoticeId } from '@/lib/pdf-document/pdf-notices';
import type { PdfSignedNotice } from '@/lib/pdf-document/pdf-signatures';
import { PdfClaimsDialog } from './PdfClaimsDialog';
import { PdfLimitsDialog } from './PdfLimitsDialog';
import { PdfNoticeBar } from './PdfNoticeBar';
import { PdfRepairDialog } from './PdfRepairDialog';
import { PdfXfaDialog } from './PdfXfaDialog';

export function PdfFileNotices({
  permissions,
  liftLimits,
  repaired,
  canChange,
  noFields = false,
  xfa = null,
  signed = null,
  onTakeText,
  onSignatures,
  scans = false,
  onRecognise,
  claims = [],
}: {
  permissions: PdfPermissions;
  liftLimits: (password: string) => Promise<boolean>;
  repaired: boolean;
  /** Whether the person's mode can change the PDF. */
  canChange: boolean;
  /** Whether to say the PDF has no fields (usePdfNoFieldsNotice). */
  noFields?: boolean;
  /** The file's form is an XFA form; `fillable`: it has a field the person may fill. */
  xfa?: { readonly fillable: boolean } | null;
  /** Takes the Text tool in hand: the no-fields notice's action. */
  onTakeText?: () => void;
  /** Which signed notice applies: none, signed, or changed since. */
  signed?: PdfSignedNotice | null;
  /** Opens the Signatures panel: the signed notice's action. */
  onSignatures?: () => void;
  /** Whether to say pages are scans waiting to be recognised (scans.md "Knowing a scanned page"). */
  scans?: boolean;
  /** Opens Recognise text: the scans notice's action. */
  onRecognise?: () => void;
  /** The conformance claims the file makes (saving.md "Conformance claims"). */
  claims?: readonly string[];
}) {
  const [dismissed, setDismissed] = useState<ReadonlySet<PdfFileNoticeId>>(new Set());
  const [asking, setAsking] = useState<PdfFileNoticeId | null>(null);
  const shown = pdfFileNotices({
    repaired,
    permissions,
    canChange,
    noFields,
    xfa,
    signed,
    scans,
    claims,
  }).find((notice) => !dismissed.has(notice.id));
  const close = () => setAsking(null);
  const dismiss = (id: PdfFileNoticeId) => setDismissed((was) => new Set(was).add(id));
  const act = (id: PdfFileNoticeId) => {
    if (id === 'signed') return onSignatures?.();
    if (id === 'scans') return onRecognise?.();
    if (id !== 'no-fields') return setAsking(id);
    dismiss(id);
    onTakeText?.();
  };
  return (
    <>
      {shown ? (
        <PdfNoticeBar
          sentence={shown.sentence}
          action={shown.action}
          onAction={() => act(shown.id)}
          onDismiss={() => dismiss(shown.id)}
        />
      ) : null}
      {asking === 'limits' ? <PdfLimitsDialog liftLimits={liftLimits} onClose={close} /> : null}
      {asking === 'repaired' ? <PdfRepairDialog canChange={canChange} onClose={close} /> : null}
      {asking === 'claims' ? <PdfClaimsDialog claims={claims} onClose={close} /> : null}
      {asking === 'xfa' ? (
        <PdfXfaDialog filling={canChange && (xfa?.fillable ?? false)} onClose={close} />
      ) : null}
    </>
  );
}
