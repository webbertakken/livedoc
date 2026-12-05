// A certificate signature a file arrives with (docs/specs/035-pdf-documents/signing.md "The signatures panel",
// "Certified files"): what the file says of it, what its byte range covers, and what the check found. Nothing here
// says who is trusted.
import { PDF_NAME_MAX_CHARS, PDF_PROPERTY_MAX_CHARS } from './limits';

/** Whom a signature's certificate names. A certificate says this of itself: it is shown, never trusted. */
export type SignerCertificate = {
  readonly name: string;
  readonly organisation: string;
  /** The name of who issued it. */
  readonly issuer: string;
  /** Milliseconds since the epoch. */
  readonly validFrom: number;
  readonly validTo: number;
  /** Its serial number, in hexadecimal. */
  readonly serial: string;
};

/**
 * What checking a signature found: its covered bytes and signature agree with its certificate (intact), they do not
 * (changed), it is a kind LiveDoc can't check (unchecked), or it is past those checked on open (not yet).
 */
export type SignatureCheck = 'intact' | 'changed' | 'unchecked' | 'not-yet';

/** What a certifying signature allows afterwards. */
export type Certification = 'no-changes' | 'fields' | 'fields-and-marks';

/** The encoding of a document time stamp, a time stamp with no signer (ISO 32000-2 12.8.5). */
export const DOCUMENT_TIME_STAMP = 'ETSI.RFC3161';

/**
 * A signature's trusted time stamp (signing.md "The signatures panel"): checked, with the time it gives and the authority
 * its certificate names; or one that can't be checked, whose time is not shown.
 */
export type SignatureTimeStamp =
  | { readonly checked: true; readonly time: number; readonly authority: string }
  | { readonly checked: false };

export type FileSignature = {
  /** How the file says it is encoded (`ETSI.CAdES.detached`); empty where it names nothing. */
  readonly encoding: string;
  /** When it was made by the signer's own clock, as the file writes a date; empty where it gives none. */
  readonly time: string;
  readonly reason: string;
  /** The whole file, the file before later changes, or nothing that can be said. */
  readonly covers: 'whole-file' | 'earlier-state' | 'unknown';
  /** How many bytes the file had when it was signed; null where `covers` is unknown. */
  readonly signedBytes: number | null;
  /** What it allows afterwards where it certifies the file; null where it does not. */
  readonly certifies: Certification | null;
  /** Whom its certificate names; null where its bytes hold no certificate its signer names. */
  readonly signer: SignerCertificate | null;
  readonly check: SignatureCheck;
  /** Its trusted time stamp; null where it carries none or was not checked yet. */
  readonly timeStamp: SignatureTimeStamp | null;
  /** Whether a DSS in the file names it (signing.md "Which signature, and whether a DSS names it"). */
  readonly verificationInformation: boolean;
  /** The full name of the signed signature field whose signature names its byte range; null where none does. */
  readonly field: string | null;
};

/** A signature as the reader hands it over: the file's own words and numbers, unchecked. */
export type SignatureRead = {
  readonly encoding: string;
  readonly time: string;
  readonly reason: string;
  /** The byte range: a start and a length, twice. */
  readonly byteRange: readonly number[];
  /** The standard's number for what a certifying signature allows: 1, 2 or 3; anything else certifies nothing. */
  readonly permission: number;
};

const CERTIFICATIONS: Readonly<Record<number, Certification>> = {
  1: 'no-changes',
  2: 'fields',
  3: 'fields-and-marks',
};

/**
 * A byte range's runs, or null: the range is two runs, the first from the file's start, the second after it, both
 * inside the file. Between them sits the signature itself.
 */
export function byteRangeRuns(
  range: readonly number[],
  fileBytes: number,
): { readonly first: number; readonly second: number; readonly last: number } | null {
  if (range.length !== 4 || !range.every((n) => Number.isSafeInteger(n) && n >= 0)) return null;
  const [start, first, second, last] = range as unknown as [number, number, number, number];
  if (start !== 0 || first === 0 || second < first || second + last > fileBytes) return null;
  return { first, second, last };
}

function signedBytesOf(range: readonly number[], fileBytes: number): number | null {
  const runs = byteRangeRuns(range, fileBytes);
  return runs ? runs.second + runs.last : null;
}

/**
 * The file's certification (signing.md "Certified files"): its first certificate signature's, where that one
 * certifies. The first is the one that signed the fewest bytes; one whose bytes can't be said comes after, in the
 * file's order. A document time stamp signs nothing as a person, so it is passed over. Null where none certifies.
 */
export function fileCertification(signatures: readonly FileSignature[]): Certification | null {
  const signers = signatures.filter((signature) => signature.encoding !== DOCUMENT_TIME_STAMP);
  const order = (signature: FileSignature) => signature.signedBytes ?? Number.POSITIVE_INFINITY;
  const first = signers.reduce<FileSignature | null>(
    (earliest, signature) =>
      earliest && order(earliest) <= order(signature) ? earliest : signature,
    null,
  );
  return first?.certifies ?? null;
}

export const FileSignature = {
  /** The signature a file of `fileBytes` bytes holds, with whom its certificate names and what its check found. */
  of: (
    read: SignatureRead,
    fileBytes: number,
    signer: SignerCertificate | null,
    check: SignatureCheck,
    timeStamp: SignatureTimeStamp | null = null,
    verificationInformation = false,
    field: string | null = null,
  ): FileSignature => {
    const signedBytes = signedBytesOf(read.byteRange, fileBytes);
    return {
      encoding: read.encoding.slice(0, PDF_NAME_MAX_CHARS),
      time: read.time.slice(0, PDF_NAME_MAX_CHARS),
      reason: read.reason.slice(0, PDF_PROPERTY_MAX_CHARS),
      covers:
        signedBytes === null
          ? 'unknown'
          : signedBytes === fileBytes
            ? 'whole-file'
            : 'earlier-state',
      signedBytes,
      certifies: CERTIFICATIONS[read.permission] ?? null,
      signer,
      check,
      timeStamp,
      verificationInformation,
      field,
    };
  },
} as const;
