'use client';

// What Tools > Protect shows (docs/specs/035-pdf-documents/redaction-and-protection.md "Protection"): Editing's question
// on a signed file; the permissions password's dialog where this person may not yet change the protection; then the
// dialog, or Remove protection's question, Cancel its default.
import { OfficeDialog } from '@/components/office/OfficeDialog';
import { REMOVE_PROTECTION_COPY } from '@/lib/pdf-document/pdf-protect';
import type { PdfProtecting } from '@/lib/pdf-document/usePdfProtect';
import { PdfEditAnywayDialog } from './PdfEditAnywayDialog';
import { PdfLimitsDialog } from './PdfLimitsDialog';
import { PdfProtectDialog } from './PdfProtectDialog';

export function PdfProtectDialogs({
  protecting,
  liftLimits,
}: {
  protecting: PdfProtecting;
  // Gives the engine the permissions password (opening.md "Passwords").
  liftLimits: (password: string) => Promise<boolean>;
}) {
  const { phase, read, intent } = protecting;
  if (protecting.invalidating)
    return (
      <PdfEditAnywayDialog
        sentence={protecting.invalidating}
        onEditAnyway={protecting.editAnyway}
        onCancel={protecting.keepSigned}
      />
    );
  if (phase === 'permissions')
    return (
      <PdfLimitsDialog
        liftLimits={liftLimits}
        onClose={protecting.cancel}
        onLifted={protecting.lifted}
      />
    );
  const busy = phase === 'protecting';
  if (!read || (phase !== 'setting' && phase !== 'removing' && !busy)) return null;
  if (intent === 'set')
    return (
      <PdfProtectDialog
        read={read}
        busy={busy}
        onProtect={protecting.protect}
        onCancel={protecting.cancel}
      />
    );
  return (
    <OfficeDialog
      open
      onClose={protecting.cancel}
      title={REMOVE_PROTECTION_COPY.title}
      primary={{ label: REMOVE_PROTECTION_COPY.remove, onPress: protecting.remove, disabled: busy }}
      cancelFirst
    >
      <p className="text-body">{REMOVE_PROTECTION_COPY.question}</p>
    </OfficeDialog>
  );
}
