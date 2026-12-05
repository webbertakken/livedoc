'use client';

// A visible certificate signature's graphic (docs/specs/035-pdf-documents/signing.md "The visible appearance": Its
// graphic): None at first, one of the person's kept signatures, or a PNG or JPEG they choose, of at most
// PDF_SIGNATURE_PICTURE_MAX_BYTES. A chosen picture is read here and held in memory alone until the dialog closes; a
// kept one is read when the signature is made, as the Sign control reads it.
import { useCallback, useMemo, useState } from 'react';
import type { BlobKey } from '@livedoc/document';
import {
  PDF_SIGNATURE_PICTURE_MAX_BYTES,
  StampPictureBytes,
  type CustomStampRecord,
  type StampPictureType,
} from '@livedoc/pdf-documents';
import type { SignatureGraphic } from '@livedoc/pdf-documents/signing';
import { debugLog } from '@/lib/debug-log';
import { GRAPHIC_REFUSED_COPY } from './certificate-signing-copy';
import type { StampPictureUrl } from './stamp-picture-urls';

/** The person's kept signatures, their pictures as drawn, and how a kept one's picture is read. */
export type KeptGraphics = {
  readonly stamps: readonly CustomStampRecord[];
  readonly pictures: ReadonlyMap<BlobKey, StampPictureUrl>;
  readonly read: (stamp: CustomStampRecord) => Promise<Uint8Array<ArrayBuffer>>;
};

/** What the graphic is: none, a kept signature by its id, or a picture chosen, with its bytes. */
export type CertificateGraphicChoice =
  | { readonly kind: 'none' }
  | { readonly kind: 'kept'; readonly id: string }
  | {
      readonly kind: 'picture';
      readonly name: string;
      readonly type: StampPictureType;
      readonly bytes: Uint8Array<ArrayBuffer>;
    };

/** The dialog's Graphic: what is chosen, what may be, and why a picture was not taken. */
export type CertificateGraphic = {
  readonly choice: CertificateGraphicChoice;
  /** The kept signatures offered; initials are not. */
  readonly kept: readonly CustomStampRecord[];
  readonly pictures: ReadonlyMap<BlobKey, StampPictureUrl>;
  readonly problem: string | null;
  readonly choose: (choice: Exclude<CertificateGraphicChoice, { kind: 'picture' }>) => void;
  /** Choose a picture…: taken where it is a PNG or JPEG small enough. */
  readonly pick: (file: File | null) => Promise<void>;
};

const NONE: CertificateGraphicChoice = { kind: 'none' };
const NO_KEPT: KeptGraphics = {
  stamps: [],
  pictures: new Map(),
  read: () => Promise.reject(new Error('no kept signatures')),
};

/** The type a picture's bytes are, of those a graphic may be; null for any other. */
const typeOf = (bytes: Uint8Array): StampPictureType | null =>
  StampPictureBytes.fit('png', bytes)
    ? 'png'
    : StampPictureBytes.fit('jpeg', bytes)
      ? 'jpeg'
      : null;

export function useCertificateGraphic(given: KeptGraphics | null): {
  graphic: CertificateGraphic;
  /** The graphic as the signing takes it; null for none. Throws where a kept one is gone or cannot be read. */
  resolve: () => Promise<SignatureGraphic | null>;
  reset: () => void;
} {
  const source = given ?? NO_KEPT;
  const [choice, setChoice] = useState<CertificateGraphicChoice>(NONE);
  const [problem, setProblem] = useState<string | null>(null);
  const kept = useMemo(
    () => source.stamps.filter((stamp) => stamp.signing === 'signature'),
    [source.stamps],
  );

  const choose = useCallback((chosen: Exclude<CertificateGraphicChoice, { kind: 'picture' }>) => {
    setProblem(null);
    setChoice(chosen);
  }, []);

  const pick = useCallback(async (file: File | null) => {
    if (!file) return;
    const bytes =
      file.size > PDF_SIGNATURE_PICTURE_MAX_BYTES ? null : new Uint8Array(await file.arrayBuffer());
    const type = bytes && typeOf(bytes);
    if (!bytes || !type) {
      debugLog('[pdf] sign-refused reason=not_a_picture');
      setProblem(GRAPHIC_REFUSED_COPY);
      return;
    }
    setProblem(null);
    setChoice({ kind: 'picture', name: file.name, type, bytes });
  }, []);

  const { read, stamps } = source;
  const resolve = useCallback(async (): Promise<SignatureGraphic | null> => {
    if (choice.kind === 'none') return null;
    if (choice.kind === 'picture') return { type: choice.type, bytes: choice.bytes };
    const stamp = stamps.find((each) => each.id === choice.id);
    if (!stamp) throw new Error('kept signature gone');
    return { type: stamp.picture.type, bytes: await read(stamp) };
  }, [choice, stamps, read]);

  const reset = useCallback(() => {
    setChoice(NONE);
    setProblem(null);
  }, []);

  return {
    graphic: { choice, kept, pictures: source.pictures, problem, choose, pick },
    resolve,
    reset,
  };
}
