// The notices about a PDF's file, in the notice bar's order (docs/specs/035-pdf-documents/reading-surface.md
// "Notices"): repaired first, then what its permissions ask, then that it is signed (signing.md "Changes after a
// signature"), then the conformance claims a change removes (saving.md "Conformance claims"), then that it has no
// fields (fields.md "A PDF with no fields"), then that its form is an XFA form (fields.md "XFA"), then that its pages are
// scans (scans.md). Each is one or two sentences and one action.
import type { PdfDocumentInfo, PdfPermissions } from '@livedoc/pdf-documents';
import { PDF_LIMITS_COPY, pdfLimitsNotice } from './pdf-limits';
import { isFillable } from './pdf-field-tabbing';
import { PDF_SIGNATURES_COPY, type PdfSignedNotice } from './pdf-signatures';
import type { PdfFormFields } from './usePdfFormFields';
import { PDF_SCANS_COPY } from './pdf-recognition-copy';

/** opening.md "Damaged files": the notice, and Details' dialog. */
export const PDF_REPAIRED_COPY = {
  notice: 'This PDF was damaged. LiveDoc repaired it to show it; the file itself is unchanged.',
  changes: 'Changes to this PDF are saved as a repaired copy.',
  action: 'Details',
  title: 'Repaired PDF',
  rebuilt:
    "LiveDoc rebuilt this PDF's index of where each part of the file lies, to show it. The file itself is unchanged.",
  saved:
    'Changes are saved as a repaired copy: the whole file written anew, never added to its end.',
} as const;

/** fields.md "A PDF with no fields": the notice, and its action, which takes the Text tool. */
export const PDF_NO_FIELDS_COPY = {
  notice: 'This PDF has no fields. Use Text and Tick to fill it in.',
  action: 'Text',
} as const;

/** fields.md "XFA": the notice, its second sentence where filling removes the XFA data, and Learn more's dialog. */
export const PDF_XFA_COPY = {
  notice: 'This form was made with XFA, an older form technology. LiveDoc shows its static pages.',
  filling: 'Filling this form removes its XFA data, so other readers show what you filled in.',
  action: 'Learn more',
  title: 'XFA forms',
  what: 'XFA is an older way of making PDF forms, which only some software still reads.',
  shown:
    'LiveDoc shows the pages this file carries for software that does not read XFA, and keeps its XFA data as it came.',
  filled:
    'Filling a field removes the XFA data from the file written, so every reader shows the values you filled in.',
} as const;

const listed = new Intl.ListFormat('en-GB', { style: 'long', type: 'conjunction' });

/** saving.md "Conformance claims": the notice before any change, and Learn more's dialog. */
export const PDF_CLAIMS_COPY = {
  /** What the notice says of a file claiming `claims`, as "PDF/A-2b". */
  notice: (claims: readonly string[]) =>
    `This PDF claims ${listed.format(claims)}. Changing it removes the ${claims.length === 1 ? 'claim' : 'claims'}.`,
  action: 'Learn more',
  title: 'Conformance claims',
  /** What each standard is for, by how its claims begin. */
  standards: {
    'PDF/A': 'PDF/A is a standard for files kept in archives, to be read the same for decades.',
    'PDF/UA': 'PDF/UA is a standard for files that screen readers and other aids can read.',
    'PDF/X': 'PDF/X is a standard for files a print shop prints.',
  },
  removed:
    "LiveDoc can't prove that a changed PDF still meets a standard, so a changed PDF no longer claims to.",
  unchanged: 'A PDF nobody changes downloads exactly as it came, with its claims.',
} as const;

/** What each standard among `claims` is for, in the table's order. */
export const claimedStandards = (claims: readonly string[]): readonly string[] =>
  Object.entries(PDF_CLAIMS_COPY.standards)
    .filter(([standard]) => claims.some((claim) => claim.startsWith(standard)))
    .map(([, purpose]) => purpose);

export type PdfFileNoticeId =
  'repaired' | 'limits' | 'signed' | 'claims' | 'no-fields' | 'xfa' | 'scans';

export type PdfFileNotice = {
  readonly id: PdfFileNoticeId;
  readonly sentence: string;
  readonly action: string;
};

/** What the bar has to say of this file, in its order; `canChange`: whether the person's mode can change the PDF. */
export function pdfFileNotices({
  repaired,
  permissions,
  canChange,
  noFields = false,
  xfa = null,
  signed = null,
  scans = false,
  claims = [],
}: {
  repaired: boolean;
  permissions: PdfPermissions;
  canChange: boolean;
  /** Whether to say the PDF has no fields: a fill mark's tool first taken on one (usePdfNoFieldsNotice). */
  noFields?: boolean;
  /** The file's form is an XFA form; `fillable`: it has a field the person may fill. */
  xfa?: { readonly fillable: boolean } | null;
  /** Which signed notice applies (pdf-signatures.ts signedNotice): none, signed, or changed since. */
  signed?: PdfSignedNotice | null;
  /** Whether pages wait to be recognised and the person may recognise them (scans.md "Knowing a scanned page"). */
  scans?: boolean;
  /** The conformance claims the file makes, said where the person may remove them by a change. */
  claims?: readonly string[];
}): PdfFileNotice[] {
  const notices: PdfFileNotice[] = [];
  if (repaired)
    notices.push({
      id: 'repaired',
      sentence: canChange
        ? `${PDF_REPAIRED_COPY.notice} ${PDF_REPAIRED_COPY.changes}`
        : PDF_REPAIRED_COPY.notice,
      action: PDF_REPAIRED_COPY.action,
    });
  const limits = pdfLimitsNotice(permissions);
  if (limits) notices.push({ id: 'limits', sentence: limits, action: PDF_LIMITS_COPY.action });
  if (signed)
    notices.push({
      id: 'signed',
      sentence:
        typeof signed === 'object'
          ? signed.invalidates
          : signed === 'signed'
            ? PDF_SIGNATURES_COPY.signedNotice
            : PDF_SIGNATURES_COPY.changedNotice,
      action: PDF_SIGNATURES_COPY.action,
    });
  if (canChange && claims.length > 0)
    notices.push({
      id: 'claims',
      sentence: PDF_CLAIMS_COPY.notice(claims),
      action: PDF_CLAIMS_COPY.action,
    });
  if (noFields)
    notices.push({
      id: 'no-fields',
      sentence: PDF_NO_FIELDS_COPY.notice,
      action: PDF_NO_FIELDS_COPY.action,
    });
  if (xfa)
    notices.push({
      id: 'xfa',
      sentence:
        canChange && xfa.fillable
          ? `${PDF_XFA_COPY.notice} ${PDF_XFA_COPY.filling}`
          : PDF_XFA_COPY.notice,
      action: PDF_XFA_COPY.action,
    });
  if (scans)
    notices.push({ id: 'scans', sentence: PDF_SCANS_COPY.notice, action: PDF_SCANS_COPY.action });
  return notices;
}

/** The XFA notice's say of a file (fields.md "XFA"): none but for an XFA form; fields unread hold none to fill. */
export const pdfXfaNotice = (
  form: PdfDocumentInfo['form'] | null,
  fields: PdfFormFields | null,
): { readonly fillable: boolean } | null =>
  form === 'xfa' ? { fillable: (fields ?? []).some((page) => page.some(isFillable)) } : null;
