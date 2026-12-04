// Making a drawn signature (docs/specs/035-pdf-documents/signing.md "Drawn signatures"): its picture made in the
// browser, its natural size by its kind. Kept for reuse, it is a custom stamp marked for signing, sent and made as one
// is, and joins the person's stamps; not kept, it is minted here and never sent but with the document it is placed in.
// Either way its bytes are answered with it, so placing it reads nothing back. A refusal is said in the spec's words.
import { blobKeyOf } from '@livedoc/document';
import {
  PDF_KEPT_SIGNATURES,
  type CustomStampRecord,
  type SigningKind,
} from '@livedoc/pdf-documents';
import { ApiError } from '@/lib/api/core';
import { apiCreateCustomStamp, apiDeleteCustomStamp } from '@/lib/api/custom-stamps';
import { sendBlob } from '@/lib/blob-store/send-blob';
import { debugLog } from '@/lib/debug-log';
import { thisBrowserBlobs } from '@/lib/offline/offline-blobs';
import type { KeptPicture, PictureRefusal } from './custom-stamp-picture';
import { changedCustomStamp, rememberCustomStamp } from './custom-stamps';
import { signatureNatural } from './signature-picture';

/** What a person sees when a drawn signature is not made, kept or placed, by why (signing.md "Drawn signatures"). */
export const SIGNATURE_COPY = {
  unreadable: 'That picture couldn’t be read. Choose a PNG, JPEG or SVG.',
  too_large: 'That picture is too large for a signature. Choose a smaller one.',
  too_many_signatures: `You keep the most signatures LiveDoc keeps (${PDF_KEPT_SIGNATURES}). Remove one in Manage signatures first.`,
  too_many_initials: `You keep the most initials LiveDoc keeps (${PDF_KEPT_SIGNATURES}). Remove one in Manage signatures first.`,
  files_full: 'Your files are full. Free some space, then try again.',
  failed: 'That signature couldn’t be made. Try again.',
  not_placed: 'That signature couldn’t be placed. Try again.',
  not_removed: 'That signature couldn’t be removed. Try again.',
} as const satisfies Record<
  | PictureRefusal
  | 'too_many_signatures'
  | 'too_many_initials'
  | 'files_full'
  | 'failed'
  | 'not_placed'
  | 'not_removed',
  string
>;

/** (default) A kept signature's name and category, by its kind: never shown as a stamp's. */
export const SIGNING_NAMES: Readonly<Record<SigningKind, { name: string; category: string }>> = {
  signature: { name: 'Signature', category: 'Signatures' },
  initials: { name: 'Initials', category: 'Initials' },
};

export type SignatureForm = {
  readonly kind: SigningKind;
  readonly picture: KeptPicture;
  /** "Keep this signature" ticked. */
  readonly keep: boolean;
};

export type SignatureMade =
  | {
      readonly ok: true;
      readonly stamp: CustomStampRecord;
      readonly bytes: Uint8Array<ArrayBuffer>;
    }
  | { readonly ok: false; readonly problem: string };

function failureOf(error: unknown, kind: SigningKind): keyof typeof SIGNATURE_COPY {
  const code = error instanceof ApiError ? error.code : null;
  if (code === 'too_many_kept_signatures')
    return kind === 'signature' ? 'too_many_signatures' : 'too_many_initials';
  if (code === 'usage_exceeded') return 'files_full';
  if (code === 'custom_stamp_picture_too_large' || code === 'file_too_large') return 'too_large';
  return 'failed';
}

/** Makes a drawn signature for `ownerId`: kept where ticked, else minted here; `id` minted by the caller. */
export async function makeSignature(
  ownerId: string,
  { kind, picture, keep }: SignatureForm,
  id = `custom-${crypto.randomUUID()}`,
): Promise<SignatureMade> {
  try {
    const key = await blobKeyOf(picture.bytes);
    const input = {
      id,
      ...SIGNING_NAMES[kind],
      picture: { key, type: picture.type, width: picture.width, height: picture.height },
      natural: signatureNatural(kind, picture),
      signing: kind,
    };
    if (!keep) {
      const now = Date.now();
      return {
        ok: true,
        stamp: { ...input, createdAt: now, updatedAt: now },
        bytes: picture.bytes,
      };
    }
    await sendBlob(ownerId, key, picture.bytes);
    const stamp = await apiCreateCustomStamp(ownerId, input);
    // Kept here, so a later placing reads nothing back; a blocked keep only reads it back.
    await thisBrowserBlobs()
      .keepRead(key, picture.bytes)
      .catch((error: unknown) => debugLog('[pdf] custom-stamp-keep-skipped', String(error)));
    rememberCustomStamp(ownerId, stamp);
    debugLog(`[pdf] signature-kept kind=${kind}`);
    return { ok: true, stamp, bytes: picture.bytes };
  } catch (error) {
    const reason = failureOf(error, kind);
    debugLog(`[pdf] signature-refused reason=${reason}`, String(error));
    return { ok: false, problem: SIGNATURE_COPY[reason] };
  }
}

/** Removes a kept signature (signing.md "Drawn signatures": Manage signatures); those already placed stay. */
export async function removeSignature(
  ownerId: string,
  stamp: CustomStampRecord,
): Promise<{ readonly ok: true } | { readonly ok: false; readonly problem: string }> {
  try {
    await apiDeleteCustomStamp(ownerId, stamp.id);
    changedCustomStamp(ownerId, stamp.id, null);
    debugLog(`[pdf] signature-removed kind=${stamp.signing ?? 'signature'}`);
    return { ok: true };
  } catch (error) {
    debugLog('[pdf] signature-refused reason=not_removed', String(error));
    return { ok: false, problem: SIGNATURE_COPY.not_removed };
  }
}
