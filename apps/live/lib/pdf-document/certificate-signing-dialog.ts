// What the certificate signature dialog reads and does (docs/specs/035-pdf-documents/signing.md "Certificate
// signatures", "Certified files"): its steps, what was given, and every act; held by usePdfCertificateSigning.
import type { Certification, SignerCertificate, SigningCover } from '@livedoc/pdf-documents';
import type { SignaturePlace } from '@livedoc/pdf-documents/signing';
import type { CertificateGraphic } from './useCertificateGraphic';

/** How a visible signature's place was chosen (signing.md "Telemetry and observability"). */
export type PlaceWay = 'drag' | 'press' | 'key' | 'field';

/** The dialog's steps: the certificate file and its password, what the signature says, then, where verification
 *  information was asked for and none came, signed and saying so. */
export type CertificateSigningStep = 'certificate' | 'details' | 'signed';

/** What a signature says besides its signer, as typed. */
export type CertificateSigningDetails = {
  readonly reason: string;
  readonly place: string;
  readonly contact: string;
};

export type CertificateSigning = {
  /** The step shown; null while the dialog is closed. */
  readonly step: CertificateSigningStep | null;
  /** Whether the file is being read or the PDF signed: nothing can be changed meanwhile. */
  readonly busy: boolean;
  readonly fileName: string | null;
  readonly password: string;
  /** Whom the certificate read names, on the details step. */
  readonly certificate: SignerCertificate | null;
  readonly details: CertificateSigningDetails;
  /** This computer's time, as the details step says it. */
  readonly now: Date | null;
  /** Why the last step was refused, in words. */
  readonly problem: string | null;
  /** Show it on a page: Sign first asks where. */
  readonly visible: boolean;
  /** Lock the fields after signing; offered where `lockable`. */
  readonly lock: boolean;
  readonly lockable: boolean;
  /** Certify: what the file allows afterwards, null where it is not certified; offered where `certifiable`. */
  readonly certify: Certification | null;
  readonly certifiable: boolean;
  readonly setCertify: (certify: Certification | null) => void;
  /** The time stamp authority the host names; null where none is, and no time stamp is offered. */
  readonly timeStampAuthority: string | null;
  /** Add a trusted time stamp: offered where an authority is named. */
  readonly timeStamp: boolean;
  readonly setTimeStamp: (timeStamp: boolean) => void;
  /** Add verification information: offered while the time stamp is ticked. */
  readonly verification: boolean;
  readonly setVerification: (verification: boolean) => void;
  /** What the signed step says. */
  readonly notice: string | null;
  /** Whether the authority did not answer: Sign asks it again, Sign without it signs with this computer's time. */
  readonly unanswered: boolean;
  readonly signWithout: () => void;
  /** Whether the place is being chosen: the dialog steps aside meanwhile. */
  readonly placing: boolean;
  /** What the signature will cover, on the details step. */
  readonly cover: SigningCover | null;
  /** A visible signature's graphic. */
  readonly graphic: CertificateGraphic;
  readonly setVisible: (visible: boolean) => void;
  readonly setLock: (lock: boolean) => void;
  /** The place chosen: the dialog returns and signs there. */
  readonly choosePlace: (place: SignaturePlace, way: PlaceWay) => void;
  /** Escape or Back while choosing: the dialog returns, nothing signed. */
  readonly letPlaceGo: () => void;
  readonly choose: (file: File | null) => void;
  readonly setPassword: (password: string) => void;
  readonly setDetail: (detail: keyof CertificateSigningDetails, value: string) => void;
  /** Continue: reads the file with its password, then empties the password. */
  readonly proceed: () => void;
  readonly sign: () => void;
  /** Back: to choose another file, the certificate read dropped. */
  readonly back: () => void;
  readonly cancel: () => void;
};
