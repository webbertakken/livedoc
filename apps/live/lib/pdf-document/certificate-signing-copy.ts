// What the certificate signature dialog says (docs/specs/035-pdf-documents/signing.md "Certificate signatures" and
// "Errors"): whom a certificate names, the time from this computer, and each refusal in words. Dates are en-GB, long.
import {
  type Certification,
  PDF_SIGNING_COVER_NAMES,
  SigningCover,
  type SignerCertificate,
} from '@livedoc/pdf-documents';
import type { CertificateRefused } from '@livedoc/pdf-documents/signing';
import type { SignOutcome } from './pdf-certificate-sign';

const DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const CLOCK = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** A day as the dialog says it: "1 January 2036". */
export const longDay = (at: number | Date): string => DAY.format(at);

/** "Time from this computer: 4 December 2026, 17:20". */
export const computerTime = (now: Date): string =>
  `Time from this computer: ${longDay(now)}, ${CLOCK.format(now)}`;

/** "Time from DigiCert's time stamp, added as you sign" (signing.md "A trusted time stamp"). */
export const authorityTime = (authority: string): string =>
  `Time from ${authority}’s time stamp, added as you sign`;

/** (default) Whom a certificate with no name of its subject or issuer names. */
export const NO_NAME = 'No name';

/** "Ada Lovelace, issued by Analytical Engines CA, expires 1 January 2036". */
export const certificateNamed = (certificate: SignerCertificate): string =>
  `${certificate.name || NO_NAME}, issued by ${certificate.issuer || NO_NAME}, expires ${longDay(certificate.validTo)}`;

export const CHOOSE_CERTIFICATE_FILE = 'Choose a .p12 or .pfx file.';

/** Why a certificate file is not signed with, in words; a date where the refusal is about one. */
export function certificateRefusalCopy(refused: CertificateRefused): string {
  switch (refused.reason) {
    case 'wrong_password':
      return "That password didn't open this certificate file.";
    case 'not_a_certificate_file':
      return CHOOSE_CERTIFICATE_FILE;
    case 'expired':
      return `This certificate expired on ${longDay(refused.certificate.validTo)}.`;
    case 'not_yet_valid':
      return `This certificate is valid from ${longDay(refused.certificate.validFrom)}.`;
    case 'not_for_signing':
      return "This certificate isn't meant for signing documents.";
  }
}

/** What a person is told of a signing that did not replace the file. */
export const SIGN_REFUSED_COPY: Readonly<Record<Exclude<SignOutcome, 'signed'>, string>> = {
  damaged: 'This PDF was damaged when it arrived. Download a repaired copy and sign that.',
  changed: 'This PDF changed while you were signing. Review it and sign again.',
  not_an_addition: 'Signing this PDF rewrites it, which only an Editor can do.',
  not_the_bake: "This PDF couldn't be signed. Try again.",
  not_a_signature: "This PDF couldn't be signed. Try again.",
  cannot_check_size:
    'This PDF is too large for the room to check your signature. An Editor can sign it.',
  cannot_check_protected:
    "This PDF is protected, so the room can't check your signature. An Editor can sign it.",
  cannot_check_calculated:
    "This form calculates its values, so the room can't check your signature. An Editor can sign it.",
  failed: "This PDF couldn't be signed. Try again.",
  no_answer: "The time stamp service didn't answer. Sign with this computer's time instead?",
  no_revocation: 'The issuer gave no revocation data.',
};

const ZONE = new Intl.DateTimeFormat('en-GB', { timeZoneName: 'short' });

/** This computer's time zone at `now`, as its short name ("GMT", "CET", "GMT+5:30"). */
const zoneOf = (now: Date): string =>
  ZONE.formatToParts(now).find((part) => part.type === 'timeZoneName')?.value ?? '';

/**
 * A visible signature's lines (signing.md "The visible appearance"): "Signed by Ada Lovelace", "4 December 2026, 17:20
 * GMT", then "Reason: …" and "Place: …" where given.
 */
export function appearanceLines(
  certificate: SignerCertificate,
  details: { readonly reason: string; readonly place: string },
  now: Date,
): string[] {
  const zone = zoneOf(now);
  const lines = [
    `Signed by ${certificate.name || NO_NAME}`,
    `${longDay(now)}, ${CLOCK.format(now)}${zone ? ` ${zone}` : ''}`,
  ];
  const reason = details.reason.trim();
  const place = details.place.trim();
  if (reason) lines.push(`Reason: ${reason}`);
  if (place) lines.push(`Place: ${place}`);
  return lines;
}

/** The notice bar's sentence while a visible signature's place is chosen. */
export const CHOOSE_PLACE_COPY =
  'Drag a box for the signature, or choose a signature field. Esc goes back.';

/** "2 marks", "1 mark". */
const counted = (count: number, one: string, many: string): string =>
  `${count} ${count === 1 ? one : many}`;

/** "Ada", "Ada and Bo", "Ada, Bo and Cy". */
const listed = (parts: readonly string[]): string =>
  parts.length < 2 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;

/** A change kind's count and its words, in the order What it covers says them. */
const KINDS: ReadonlyArray<
  readonly [Exclude<keyof SigningCover, 'pages' | 'names'>, string, string]
> = [
  ['marks', 'mark', 'marks'],
  ['fieldValues', 'field value', 'field values'],
  ['comments', 'comment', 'comments'],
  ['removals', 'removal', 'removals'],
  ['turns', 'turned page', 'turned pages'],
];

/**
 * What a signature will cover, line by line (signing.md "Certificate signatures": What it covers): the pages, then the
 * live changes waiting to be written in by kind and who made them, or that none wait.
 */
export function coverLines(cover: SigningCover): string[] {
  const pages =
    cover.pages === 1
      ? 'The 1 page, as it shows now.'
      : `All ${cover.pages} pages, as they show now.`;
  if (!SigningCover.waiting(cover)) return [pages, 'No changes wait to be written in.'];
  const kinds = KINDS.flatMap(([kind, one, many]) => {
    const count = cover[kind];
    return count > 0 ? [counted(count, one, many)] : [];
  });
  const lines = [pages, `Written in as it is signed: ${kinds.join(', ')}.`];
  const { names } = cover;
  if (names.length === 0) return lines;
  const others = names.length - PDF_SIGNING_COVER_NAMES;
  const shown = names.slice(0, PDF_SIGNING_COVER_NAMES);
  lines.push(`By ${listed(others > 0 ? [...shown, counted(others, 'other', 'others')] : shown)}.`);
  return lines;
}

/** A file chosen as a visible signature's graphic that is not one (signing.md "The visible appearance"). */
export const GRAPHIC_REFUSED_COPY = 'Choose a PNG or JPEG picture of at most 1 MB.';

/** A time stamp alone the authority did not answer (signing.md "A time stamp alone": Its dialog). */
export const TIME_STAMP_NO_ANSWER = "The time stamp service didn't answer. Try again later.";

/** What a time stamp alone proves, as its dialog says (signing.md "A time stamp alone": Its dialog). */
export const timeStampProves = (authority: string): string =>
  `A time stamp from ${authority} proves this PDF existed as it is now. It replaces the stored file, as signing does.`;

/** signing.md "Verification information when signing": what a signing says where no issuer gave revocation data. */
export const VERIFICATION_MISSING_SIGNED =
  'Signed with a trusted time stamp. The issuer gave no revocation data, so no verification information was added.';

/** signing.md "Its dialog" (a time stamp alone): what it says where the authority's issuer gave no revocation data. */
export const VERIFICATION_MISSING_TIME_STAMPED =
  'Time stamp added. Its issuer gave no revocation data, so no verification information was added.';

/** The tick that asks for verification information, in both dialogs. */
export const ADD_VERIFICATION_COPY = 'Add verification information';

/** The details step's Certify choice (signing.md "Certified files"): each value, and what it reads. */
export const CERTIFY_CHOICES: ReadonlyArray<readonly [Certification | 'none', string]> = [
  ['none', 'Don’t certify'],
  ['no-changes', 'No changes allowed'],
  ['fields', 'Filling in and signing allowed'],
  ['fields-and-marks', 'Filling in, signing and marks allowed'],
];
