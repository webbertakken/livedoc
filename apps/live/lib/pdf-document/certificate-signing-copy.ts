// What the certificate signature dialog says (docs/specs/035-pdf-documents/signing.md "Certificate signatures" and
// "Errors"): whom a certificate names, the time from this computer, and each refusal in words. Dates are en-GB, long.
import type { SignerCertificate } from '@livedoc/pdf-documents';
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
