// Signing with a certificate (docs/specs/035-pdf-documents/signing.md "Certificate signatures"): a person's `.p12` or
// `.pfx` read in the browser, its key imported again as non-extractable, the certificate refused where it is not
// valid now or not meant for signing; then a file signed at PAdES B-B as an addition, the time the signer's clock's.
// Signed visibly, in a box drawn on a page or an empty signature field, the field, its widget and its appearance are
// written in the signing's own addition; Lock after signing locks every field. A signature not visible is always a
// field of its own, so no field the file shows is changed. Nothing here leaves the page: no file, password or key is
// stored, sent or logged.
import {
  CryptoKeySigner,
  P12Signer,
  PDF,
  PdfArray,
  PdfDict,
  PdfName,
  PdfNumber,
  type PDFPage,
  type PdfRef,
  type Signer,
} from '@libpdf/core';
import * as asn1js from 'asn1js';
import * as pkijs from 'pkijs';
import { StampPictureBytes, type StampPictureType } from '../custom-stamp';
import type { SignerCertificate } from '../file-signature';
import type { Box } from '../mark';
import { MarkTurn } from '../mark-turn';
import { LOCKED, streamOf, type MarkFaceWriting } from './annotate';
import {
  certificateAppearance,
  certificateLayout,
  certificateRuns,
  certificateWords,
} from './certificate-appearance';
import { embeddedFaces } from './embedded-faces';
import { loadTypesetter, type HarfBuzzLoad, type MarkFaceSource } from './typesetter';
import {
  PDF_CERTIFICATE_FILE_MAX_BYTES,
  PDF_SIGNATURE_FIELD_MAX_CHARS,
  PDF_SIGNATURE_RESERVED_BYTES,
  PDF_TIME_STAMPED_RESERVED_BYTES,
} from '../limits';
import { certificateFacts } from './signer';
import type { RevocationRelay, VerificationGathered } from './revocation-relay';
import { relayAuthority, type TimeStampRelay } from './time-stamp-authority';
import { verificationFor } from './verification-added';

export type { TimeStampRelay } from './time-stamp-authority';
export type { RevocationRelay, VerificationGathered } from './revocation-relay';

/** A certificate file read: whom it names, and the signer holding its key; or why it is refused. */
export type CertificateRead =
  | { readonly ok: true; readonly certificate: SignerCertificate; readonly signer: Signer }
  | CertificateRefused;

/** Why a certificate file is not signed with (signing.md "Errors"); one read but not usable names its certificate. */
export type CertificateRefused =
  | { readonly ok: false; readonly reason: 'not_a_certificate_file' | 'wrong_password' }
  | {
      readonly ok: false;
      readonly reason: 'expired' | 'not_yet_valid' | 'not_for_signing';
      readonly certificate: SignerCertificate;
    };

/** Why a file is not signed: it cannot take an addition, the time stamp authority did not answer, or it failed. */
export type SignRefusal = 'damaged' | 'no_answer' | 'failed';

/** Verification information after signing that found none to add: how many certificates named an address. */
export type NoRevocation = {
  readonly ok: false;
  readonly reason: 'no_revocation';
  readonly missing: number;
};

/** The level a file was signed at (signing.md "Levels"), a time stamp alone, or verification information after. */
export type SignedLevel = 'B-B' | 'B-T' | 'B-LT' | 'time-stamp' | 'verification';

export type Signed =
  | {
      readonly ok: true;
      readonly bytes: Uint8Array<ArrayBuffer>;
      readonly level: SignedLevel;
      /** What verification information gathered, where it was asked for. */
      readonly verification?: VerificationGathered;
    }
  | { readonly ok: false; readonly reason: SignRefusal }
  | NoRevocation;

/** Where a visible signature shows: a box drawn on a page (by its index), or an empty signature field, by name. */
export type SignaturePlace =
  | { readonly kind: 'box'; readonly page: number; readonly rect: Box }
  | { readonly kind: 'field'; readonly name: string };

/** A visible signature's graphic (signing.md "The visible appearance": Its graphic): a PNG or a JPEG, its bytes. */
export type SignatureGraphic = { readonly type: StampPictureType; readonly bytes: Uint8Array };

/** A visible signature: where it shows, its appearance's lines and its graphic (signing.md "The visible appearance"). */
export type VisibleSignature = {
  readonly place: SignaturePlace;
  readonly lines: readonly string[];
  readonly graphic?: SignatureGraphic;
};

/** What a signature says besides the signer: each trimmed and held to `PDF_SIGNATURE_FIELD_MAX_CHARS`. */
export type SigningDetails = {
  readonly reason?: string;
  readonly place?: string;
  readonly contact?: string;
  /** When it is signed, by the signer's own clock. */
  readonly now: Date;
  /** Where it shows; not visible where absent. */
  readonly visible?: VisibleSignature;
  /**
   * A trusted time stamp (signing.md "A trusted time stamp"): the address its query goes to, the relay, with the
   * headers that say who asks; a `fetch` of its own in tests.
   */
  readonly timeStamp?: TimeStampRelay;
  /**
   * Verification information (signing.md "Verification information when signing"): the revocation relay; only with a
   * time stamp. Where no issuer answers, the signature is B-T and no DSS is written.
   */
  readonly verification?: RevocationRelay;
  /** Lock after signing: every field locked by it. */
  readonly lock?: boolean;
  /** The mark faces' files, read only where an appearance's line needs them. */
  readonly faces?: MarkFaceSource;
  readonly harfbuzz?: HarfBuzzLoad;
};

// Key usage's bits as a BIT STRING's first byte has them: digitalSignature (0) and nonRepudiation (1).
const KEY_USAGE = '2.5.29.15';
const SIGNS = 0b1100_0000;

/** Whether the certificate's key usage, where it names one, allows signing documents. */
function signsDocuments(certificate: pkijs.Certificate): boolean {
  const usage = certificate.extensions?.find((extension) => extension.extnID === KEY_USAGE);
  if (!usage) return true;
  const bits = asn1js.fromBER(usage.extnValue.valueBlock.valueHexView.slice().buffer).result;
  if (!(bits instanceof asn1js.BitString)) return false;
  const first = bits.valueBlock.valueHexView[0] ?? 0;
  return (first & SIGNS) !== 0;
}

/** The signer's key imported again as non-extractable, so its bytes cannot be read back out of the page. */
async function sealed(signer: P12Signer): Promise<Signer> {
  const key = (signer as unknown as { privateKey: CryptoKey }).privateKey;
  const pkcs8 = await crypto.subtle.exportKey('pkcs8', key);
  const again = await crypto.subtle.importKey('pkcs8', pkcs8, key.algorithm, false, ['sign']);
  return new CryptoKeySigner(
    again,
    signer.certificate,
    signer.keyType,
    signer.signatureAlgorithm,
    signer.certificateChain,
  );
}

/** Reads a certificate file with its password, judged on the signer's clock at `now`. */
export async function readCertificateFile(
  bytes: Uint8Array,
  password: string,
  now: Date,
): Promise<CertificateRead> {
  if (bytes.byteLength === 0 || bytes.byteLength > PDF_CERTIFICATE_FILE_MAX_BYTES)
    return { ok: false, reason: 'not_a_certificate_file' };
  let signer: P12Signer;
  try {
    signer = await P12Signer.create(bytes, password);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      reason: /password|integrity|MAC/i.test(message) ? 'wrong_password' : 'not_a_certificate_file',
    };
  }
  const parsed = asn1js.fromBER(signer.certificate.slice().buffer);
  const held = new pkijs.Certificate({ schema: parsed.result });
  const certificate = certificateFacts(held);
  const at = now.getTime();
  if (at > certificate.validTo) return { ok: false, reason: 'expired', certificate };
  if (at < certificate.validFrom) return { ok: false, reason: 'not_yet_valid', certificate };
  if (!signsDocuments(held)) return { ok: false, reason: 'not_for_signing', certificate };
  return { ok: true, certificate, signer: await sealed(signer) };
}

const held = (text: string | undefined): string | undefined => {
  const trimmed = text?.trim().slice(0, PDF_SIGNATURE_FIELD_MAX_CHARS);
  return trimmed ? trimmed : undefined;
};

/** The first `Signature_<n>` no field of the form is named. */
function freeName(pdf: PDF): string {
  const names = new Set(
    pdf
      .getForm()
      ?.getFields()
      .map((field) => field.name) ?? [],
  );
  let n = 1;
  while (names.has(`Signature_${n}`)) n += 1;
  return `Signature_${n}`;
}

/** The standard's flag that prints an annotation; with LOCKED, a signature's invisible widget's. */
const PRINT = 4;
const NO_BOX = [0, 0, 0, 0] as const;

const boxArray = (box: readonly number[]) => new PdfArray(box.map((n) => PdfNumber.of(n)));

/**
 * The field made a widget of its own on `page`: shown in `rect`, or, not visible, in no box at all; turned `turn` as its
 * page is, its `MK` `R` saying so (signing.md "The visible appearance": On a page the file turns).
 */
function ownWidget(field: PdfDict, page: PDFPage, rect: Box | null, turn: number): void {
  field.delete('Kids');
  field.set('Type', PdfName.of('Annot'));
  field.set('Subtype', PdfName.of('Widget'));
  field.set('F', PdfNumber.of(rect ? PRINT : PRINT | LOCKED));
  field.set('P', page.ref);
  field.set('Rect', boxArray(rect ?? NO_BOX));
  if (rect && turn) field.set('MK', PdfDict.of({ R: PdfNumber.of(turn) }));
}

/** How far a widget's own `MK` `R` turns it, anticlockwise: a quarter, a half or three quarters, else none. */
function widgetTurn(widget: PdfDict): number {
  const turn = widget.getDict('MK')?.getNumber('R')?.value ?? 0;
  return turn % 90 === 0 ? (MarkTurn.normal(turn) ?? 0) : 0;
}

/** Locks every field with the signature (the standard's field lock, and the reference that says so). */
function lockAll(pdf: PDF, field: PdfDict): void {
  const all = () =>
    PdfDict.of({
      Type: PdfName.of('TransformParams'),
      Action: PdfName.of('All'),
      V: PdfName.of('1.2'),
    });
  field.set('Lock', PdfDict.of({ Type: PdfName.of('SigFieldLock'), Action: PdfName.of('All') }));
  const value = field.get('V');
  const signature = value?.type === 'ref' ? pdf.getObject(value) : null;
  if (signature?.type !== 'dict') return;
  signature.set(
    'Reference',
    PdfArray.of(
      PdfDict.of({
        Type: PdfName.of('SigRef'),
        TransformMethod: PdfName.of('FieldMDP'),
        TransformParams: all(),
      }),
    ),
  );
}

/** How the signature's field is made: its name, and what is done to it once it holds its value; null where it can't be. */
async function fieldPlan(
  pdf: PDF,
  details: SigningDetails,
): Promise<{ name: string; place: (field: PdfDict) => void; finish: () => void } | null> {
  const visible = details.visible;
  const form = pdf.getOrCreateForm();
  // The appearance's words, and the faces they are written in where Helvetica lacks a character.
  let writing: MarkFaceWriting | null = null;
  let finish = () => {};
  const words = visible ? (rect: Box) => certificateWords(rect, visible.lines) : null;
  if (visible && words) {
    const runs = certificateRuns(words([0, 0, 1000, 1000]));
    if (runs.length > 0) {
      if (!details.faces) return null;
      const loaded = await loadTypesetter(runs, details.faces, new Map(), details.harfbuzz);
      if (!loaded.ok) return null;
      const { typesetter } = loaded;
      const faces = embeddedFaces(pdf, typesetter);
      writing = {
        faces,
        setter: {
          shape: typesetter.shape,
          advance: (face, glyph) => typesetter.face(face).advances[glyph] ?? 0,
          levels: typesetter.levels,
          split: typesetter.split,
        },
      };
      finish = () => void faces.finish();
    }
  }
  // The graphic, where chosen: refused where its bytes are not the picture they say, or cannot be read.
  let image: { ref: PdfRef; aspect: number } | null = null;
  const graphic = visible?.graphic;
  if (graphic) {
    if (!StampPictureBytes.fit(graphic.type, graphic.bytes)) return null;
    try {
      const embedded =
        graphic.type === 'jpeg' ? pdf.embedJpeg(graphic.bytes) : pdf.embedPng(graphic.bytes);
      image = { ref: embedded.ref, aspect: embedded.width / embedded.height };
    } catch {
      return null;
    }
  }
  // Laid out upright in the box as it reads, turned `turn` into the box as it shows (`Rect`) by its `Matrix`.
  const appearance = (shown: Box, turn: number) => {
    const rect = MarkTurn.uprightOf(shown, turn || undefined);
    const layout = certificateLayout(rect, image?.aspect ?? null);
    const drawn = certificateAppearance(rect, words!(layout.text), writing?.setter ?? null);
    const picture = image && layout.graphic ? { ref: image.ref, box: layout.graphic } : null;
    return streamOf(pdf, drawn, writing, MarkTurn.matrix({ rect, turn }), picture);
  };
  const locked = (field: PdfDict) => {
    if (details.lock) lockAll(pdf, field);
  };

  if (visible?.place.kind === 'field') {
    const { name } = visible.place;
    const field = form.getSignatureFields().find((each) => each.name === name);
    if (!field || field.isSigned()) return null;
    const widgets = field.getWidgets();
    if (widgets.length === 0) return null;
    return {
      name,
      finish,
      place: (dict) => {
        for (const widget of widgets)
          widget.dict.set('AP', appearance(widget.rect, widgetTurn(widget.dict)));
        locked(dict);
      },
    };
  }

  const name = freeName(pdf);
  const index = visible?.place.kind === 'box' ? visible.place.page : 0;
  const page = pdf.getPage(index);
  if (!page) return null;
  const ref = form.createSignatureField(name).getRef();
  if (!ref) return null;
  const rect = visible?.place.kind === 'box' ? visible.place.rect : null;
  return {
    name,
    finish,
    place: (dict) => {
      ownWidget(dict, page, rect, page.rotation);
      if (rect) {
        dict.set('AP', appearance(rect, page.rotation));
        const list = page.dict.getArray('Annots');
        if (list) list.push(ref);
        else page.dict.set('Annots', PdfArray.of(ref));
      }
      locked(dict);
    },
  };
}

/** Signs `bytes` at PAdES B-B as an addition; a file that cannot take one is refused, never rewritten. */
export async function signWithCertificate(
  bytes: Uint8Array,
  signer: Signer,
  details: SigningDetails,
): Promise<Signed> {
  let pdf: PDF;
  try {
    pdf = await PDF.load(bytes);
  } catch {
    return { ok: false, reason: 'failed' };
  }
  if (pdf.canSaveIncrementally() !== null) return { ok: false, reason: 'damaged' };
  const reason = held(details.reason);
  const location = held(details.place);
  const contactInfo = held(details.contact);
  // The authority's answer is what B-T needs: one that fails is said by name, never signed without it unasked.
  const relayed = details.timeStamp ? relayAuthority(details.timeStamp) : null;
  const timestampAuthority = relayed?.authority ?? null;
  const verifying = timestampAuthority ? verificationFor(details.verification) : null;
  try {
    const plan = await fieldPlan(pdf, details);
    if (!plan) return { ok: false, reason: 'failed' };
    const signed = await pdf.sign({
      fieldName: plan.name,
      placeField: (field) => {
        plan.place(field);
        plan.finish();
      },
      signer,
      signingTime: details.now,
      ...(timestampAuthority
        ? { level: 'B-T', timestampAuthority, estimatedSize: PDF_TIME_STAMPED_RESERVED_BYTES }
        : { level: 'B-B', estimatedSize: PDF_SIGNATURE_RESERVED_BYTES }),
      ...(verifying?.options ?? {}),
      ...(reason ? { reason } : {}),
      ...(location ? { location } : {}),
      ...(contactInfo ? { contactInfo } : {}),
    });
    if (verifying) {
      const kept = verifying.kept(pdf, signed.bytes);
      const added = kept.gathered.ocsp + kept.gathered.crls > 0;
      return {
        ok: true,
        bytes: kept.bytes as Uint8Array<ArrayBuffer>,
        level: added ? 'B-LT' : 'B-T',
        verification: kept.gathered,
      };
    }
    return {
      ok: true,
      bytes: signed.bytes as Uint8Array<ArrayBuffer>,
      level: timestampAuthority ? 'B-T' : 'B-B',
    };
  } catch {
    return { ok: false, reason: relayed?.unanswered() ? 'no_answer' : 'failed' };
  }
}
export { timeStampDocument } from './document-time-stamp';
export { addVerificationInformation } from './verification-after';
