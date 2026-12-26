// What a PDF's certificate signatures say to a person (docs/specs/035-pdf-documents/signing.md "The signatures
// panel"; reading-surface.md "The title row", "Notices"): the title row's chip, the signed notice, and each row of the
// Signatures panel in words. A signature is intact, changed or can't be checked: never "trusted". Pure.
import {
  DOCUMENT_TIME_STAMP,
  fileCertification,
  LaterChanges,
  PdfDate,
  type FileSignature,
  type Mark,
  type PageName,
  type PageField,
  type PageInfo,
  type SignatureCheck,
  type StampMark,
} from '@livedoc/pdf-documents';
import { sanitizeFilename } from '@/lib/export-filename';
import type { PdfMode } from './pdf-modes';

export const PDF_SIGNATURES_COPY = {
  signed: 'Signed',
  changedSince: 'Signed, changed since',
  problem: 'Signature problem',
  notChecked: 'LiveDoc hasn’t checked who issued this certificate.',
  noSigner: 'No signer can be shown',
  noAuthority: 'A time stamp whose authority can’t be shown',
  signerClock: 'Time from the signer’s computer',
  timeStampUnchecked: 'Time stamp can’t be checked',
  reading: 'Checking signatures…',
  none: 'This PDF has no certificate signatures.',
  failed: 'The signatures couldn’t be read.',
  details: 'Details',
  addVerification: 'Add verification information',
  addingVerification: 'Adding…',
  download: 'Download certificate',
  viewVersion: 'View signed version',
  compareWithNow: 'Compare with now',
  version: 'Signed version',
  readOnly: 'Read only',
  backToNow: 'Back to now',
  versionFailed: 'The signed version couldn’t be opened. Try again.',
  changes: 'Changes after this signature',
  changesReading: 'Reading what changed…',
  changesFailed: 'What changed couldn’t be read.',
  changesLater: 'Open Details to read what changed',
  verificationAdded: 'Verification information added',
  changesOther: 'Other changes LiveDoc can’t list',
  pagesChanged: 'Pages changed',
  signedNotice: 'This PDF is signed. Reviewing keeps its signatures valid.',
  changedNotice: 'This PDF has changed since it was signed.',
  action: 'Signatures',
  drawn: 'Drawn signatures',
  provesNothing:
    'A drawn signature is a picture. To prove who signed and that nothing changed since, use a certificate signature.',
} as const;

const STATE: Readonly<Record<SignatureCheck, string>> = {
  intact: 'Not changed since it was signed',
  changed: 'The signed content was changed',
  unchecked: 'LiveDoc can’t check this kind of signature.',
  'not-yet': 'Checked when you open its details',
};

/** An intact signature's words where the file changed after it: the change comes first, for a hurried reader. */
const CHANGED_SINCE = {
  glyph: 'changed-since',
  state: 'Changed since it was signed',
  covers: 'The signed version, before later changes, is intact',
} as const;

const COVERS: Readonly<Record<FileSignature['covers'], string | null>> = {
  'whole-file': 'The whole file',
  'earlier-state': 'The file before later changes',
  unknown: null,
};

const CERTIFIES: Readonly<Record<NonNullable<FileSignature['certifies']>, string>> = {
  'no-changes': 'Certified: no changes allowed',
  fields: 'Certified: filling fields and signing allowed',
  'fields-and-marks': 'Certified: filling fields, signing and marks allowed',
};

/** Whether the signature holds, but for an earlier version than the file that is open. */
export const holdsEarlierOnly = ({ check, covers }: FileSignature): boolean =>
  check === 'intact' && covers === 'earlier-state';

const stateOf = (signature: FileSignature): string =>
  holdsEarlierOnly(signature) ? CHANGED_SINCE.state : STATE[signature.check];

/** A signature LiveDoc found changed, or can't check. */
const hasProblem = (signature: FileSignature): boolean =>
  signature.check === 'changed' || signature.check === 'unchecked';

/** The title row's chip: null for a file with no certificate signature. */
export function signatureChip(signatures: readonly FileSignature[]): string | null {
  if (signatures.length === 0) return null;
  if (signatures.some(hasProblem)) return PDF_SIGNATURES_COPY.problem;
  if (signatures.some((signature) => signature.covers === 'earlier-state'))
    return PDF_SIGNATURES_COPY.changedSince;
  return PDF_SIGNATURES_COPY.signed;
}

/** The signed notice the bar shows: that it is signed, changed since, or, in Editing, what a rewrite invalidates. */
export type PdfSignedNotice = 'signed' | 'changed-since' | { readonly invalidates: string };

/**
 * What Editing says of a signed file before a rewrite (signing.md "Changes after a signature", fork F8): how many
 * signatures it invalidates, and the certification with them where the file is certified.
 */
export function invalidatesCopy(signatures: number, certified: boolean): string {
  const counted = signatures === 1 ? '1 signature' : `${signatures} signatures`;
  const what = certified ? `${counted} and the certification` : counted;
  return `Editing will invalidate ${what}. The signed version stays in version history.`;
}

/**
 * Which signed notice the bar shows: none with no signature; in Editing, what a rewrite invalidates, whatever the
 * checks found; else none with any problem.
 */
export function signedNotice(
  signatures: readonly FileSignature[],
  mode: PdfMode | null = null,
): PdfSignedNotice | null {
  if (signatures.length === 0) return null;
  if (mode === 'editing')
    return {
      invalidates: invalidatesCopy(signatures.length, fileCertification(signatures) !== null),
    };
  if (signatures.some(hasProblem)) return null;
  return signatures.some((signature) => signature.covers === 'earlier-state')
    ? 'changed-since'
    : 'signed';
}

/** How dates are written: the person's own way, or one given (tests). */
export type SignatureWords = { readonly locale?: string; readonly timeZone?: string };

export type SignatureRowWords = {
  /** What the check found; `changed-since` where it holds for an earlier version alone. */
  readonly glyph: SignatureCheck | 'changed-since';
  readonly state: string;
  readonly signer: string;
  readonly covers: string | null;
  readonly when: string | null;
  readonly reason: string | null;
  readonly certifies: string | null;
  /** What Details discloses: null where no certificate can be shown. */
  readonly details: {
    readonly issuer: string;
    readonly valid: string;
    readonly serial: string;
  } | null;
  /** The row's accessible name: its state, its signer, and what LiveDoc has not checked. */
  readonly label: string;
};

/**
 * Who it is by: the signer a certificate names, or, for a document time stamp, whom its certificate claims to be:
 * anybody can make one under any name.
 */
function signedByOf({ encoding, signer, timeStamp }: FileSignature): string {
  if (encoding === DOCUMENT_TIME_STAMP)
    return timeStamp?.checked
      ? `Time stamp that says it is by ${timeStamp.authority}`
      : PDF_SIGNATURES_COPY.noAuthority;
  return signer
    ? `Signed by ${[signer.name, signer.organisation].filter(Boolean).join(', ')}`
    : PDF_SIGNATURES_COPY.noSigner;
}

/** When it was signed: a checked time stamp's time and whom it claims to be by, else the signer's clock, said as which. */
function whenOf(
  signature: FileSignature,
  at: number | null,
  moment: Intl.DateTimeFormat,
): string | null {
  const stamp = signature.timeStamp;
  if (stamp?.checked)
    return `${moment.format(stamp.time)} · Time stamp that says it is by ${stamp.authority}, which LiveDoc hasn’t checked`;
  if (at === null) return null;
  const clock = stamp ? PDF_SIGNATURES_COPY.timeStampUnchecked : PDF_SIGNATURES_COPY.signerClock;
  return `${moment.format(at)} · ${clock}`;
}

/** How a moment is written: day, short month, year, hours and minutes. */
const momentFormat = ({ locale, timeZone }: SignatureWords) =>
  new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone,
  });

/**
 * A signed version's bar ("View signed version"): who signed, when (a checked time stamp's time, else the signer's
 * clock, left out where the file gives none), and that it is read only.
 */
export function signedVersionLine(signature: FileSignature, words: SignatureWords = {}): string {
  return [signedByOf(signature), signedMoment(signature, words), PDF_SIGNATURES_COPY.readOnly]
    .filter((part) => part !== null)
    .join(' · ');
}

/** A signed version as Compare names it: "Signed by Ada Lovelace, 21 Nov 2026, 14:02". */
export function signedVersionName(signature: FileSignature, words: SignatureWords = {}): string {
  return [signedByOf(signature), signedMoment(signature, words)].filter(Boolean).join(', ');
}

/** When it was signed, written: a checked time stamp's time, else the signer's clock; none where the file gives none. */
function signedMoment(signature: FileSignature, words: SignatureWords): string | null {
  const stamp = signature.timeStamp;
  const at = stamp?.checked ? stamp.time : PdfDate.read(signature.time);
  return at === null ? null : momentFormat(words).format(at);
}

/**
 * A visible signature's button on the page (signing.md "The page button"): "<signer>, <time>: <state>"; a signed field no
 * signature matches, "Signed field <label>".
 */
export function signedFieldName(
  field: Pick<PageField, 'name' | 'label'>,
  signature: FileSignature | null,
  words: SignatureWords = {},
): string {
  if (!signature) return `Signed field ${field.label || field.name}`;
  const who = [signedByOf(signature), signedMoment(signature, words)].filter(Boolean).join(', ');
  return `${who}: ${stateOf(signature)}`;
}

/** An intact signature's words where only verification information came after it. */
const VERIFIED_SINCE = {
  glyph: 'intact',
  state: STATE.intact,
  covers: 'The whole file, but for verification information added later',
} as const;

/** The glyph and words of what a signature holds for; `changes` once what came after it is read. */
const holdsOf = (signature: FileSignature, changes: LaterChanges | null) => {
  if (!holdsEarlierOnly(signature))
    return {
      glyph: signature.check,
      state: STATE[signature.check],
      covers: COVERS[signature.covers],
    };
  return changes && LaterChanges.verifiesOnly(changes) ? VERIFIED_SINCE : CHANGED_SINCE;
};

/** A row of the Signatures panel, in its order; `changes` is what came after the signature, once read. */
export function signatureRow(
  signature: FileSignature,
  { locale, timeZone }: SignatureWords = {},
  changes: LaterChanges | null = null,
): SignatureRowWords {
  const day = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone,
  });
  const moment = momentFormat({ locale, timeZone });
  const { signer } = signature;
  const signedBy = signedByOf(signature);
  const at = PdfDate.read(signature.time);
  const { glyph, state, covers } = holdsOf(signature, changes);
  return {
    glyph,
    state,
    signer: signedBy,
    covers,
    when: whenOf(signature, at, moment),
    reason: signature.reason ? `Reason: ${signature.reason}` : null,
    certifies: signature.certifies ? CERTIFIES[signature.certifies] : null,
    details: signer
      ? {
          issuer: `Issued by ${signer.issuer}`,
          valid: `Valid from ${day.format(signer.validFrom)} to ${day.format(signer.validTo)}`,
          serial: `Serial number ${signer.serial}`,
        }
      : null,
    label: [state, signedBy, PDF_SIGNATURES_COPY.notChecked]
      .map((part) => part.replace(/\.$/, ''))
      .join('. ')
      .concat('.'),
  };
}

/** "1 mark", "2 marks". */
const counted = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** "page 1", "pages 1, 3". */
const pagesNamed = (pages: readonly number[]): string => {
  const distinct = [...new Set(pages)].sort((a, b) => a - b);
  return distinct.length === 1 ? `page ${distinct[0]}` : `pages ${distinct.join(', ')}`;
};

/** Marks of one kind of change, with the pages they are on: "2 marks added on pages 1, 3". */
const marksLine = (pages: readonly number[], done: string): string | null =>
  pages.length === 0
    ? null
    : `${counted(pages.length, 'mark', 'marks')} ${done} on ${pagesNamed(pages)}`;

/** The pages whose own words, pictures or fonts changed: "What page 1 shows was changed". */
const drawnLine = (pages: readonly number[]): string | null =>
  pages.length === 0
    ? null
    : `What ${pagesNamed(pages)} ${pages.length === 1 ? 'shows' : 'show'} was changed`;

/**
 * The changes after a signature, a line each (signing.md "The signatures panel"), first what a mark or a field would
 * never explain; one line where none is listed.
 */
export function laterChangeLines(changes: LaterChanges): string[] {
  if (LaterChanges.isEmpty(changes)) return [PDF_SIGNATURES_COPY.changesOther];
  return [
    drawnLine(changes.drawn),
    changes.other ? PDF_SIGNATURES_COPY.changesOther : null,
    changes.pages ? PDF_SIGNATURES_COPY.pagesChanged : null,
    marksLine(changes.marksAdded, 'added'),
    marksLine(changes.marksChanged, 'changed'),
    marksLine(changes.marksRemoved, 'removed'),
    changes.fieldsFilled > 0 ? `${counted(changes.fieldsFilled, 'field', 'fields')} filled` : null,
    changes.signatures > 0
      ? `${changes.signatures} more ${changes.signatures === 1 ? 'signature' : 'signatures'}`
      : null,
    changes.verification ? PDF_SIGNATURES_COPY.verificationAdded : null,
  ].filter((line) => line !== null);
}

/** A downloaded certificate's file name: the signer's, safe for a file, else "signature". */
export const signatureCertificateName = (signature: FileSignature): string =>
  `${sanitizeFilename(signature.signer?.name ?? '') || 'signature'}.cer`;

/** A drawn signature on the pages, its page's number from 1, and its row's words (signing.md "The signatures panel"). */
export type DrawnSignatureRow = {
  readonly mark: StampMark;
  readonly page: number;
  readonly words: string;
};

/** The drawn signatures and initials on the pages, in page order, each in words: "A drawn signature by Ada, page 3". */
export function drawnSignaturesOf(
  byPage: ReadonlyMap<PageName, readonly Mark[]>,
  pages: readonly PageInfo[],
): DrawnSignatureRow[] {
  return pages.flatMap((info, at) =>
    (byPage.get(info.name) ?? [])
      .filter((mark): mark is StampMark => mark.kind === 'stamp' && mark.signing !== undefined)
      .map((mark) => {
        const who = mark.author.trim() || 'someone';
        const what = mark.signing === 'initials' ? 'Drawn initials' : 'A drawn signature';
        return { mark, page: at + 1, words: `${what} by ${who}, page ${at + 1}` };
      }),
  );
}
