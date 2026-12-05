'use client';

// The PDF surface's signing (docs/specs/035-pdf-documents/signing.md "Certificate signatures", "A time stamp alone"):
// an Editor's and a Participant's, in Reviewing as Drawn signature is, a Participant's signed file an addition to the
// stored file. Who signs and where the signed file goes, shared by signing with a certificate and a time stamp alone;
// the host's time stamp authority; the kept signatures a visible signature's graphic may be; and, while a visible
// signature's place is chosen, the pages taking a drag, a press, Enter and the signature fields' controls; and a
// signature row's Add verification information.
import { useMemo } from 'react';
import type { CustomStampRecord } from '@livedoc/pdf-documents';
import { customStampPicture } from './custom-stamps';
import type { ReadPicture } from './download-pdf';
import type { PdfSigningDeps } from './pdf-certificate-sign';
import type { PdfStoredRoom } from './pdf-stored-replacement';
import { usePdfTimeStampAuthority } from './pdf-time-stamp-relay';
import { usePdfCertificatePlace } from './usePdfCertificatePlace';
import { usePdfCertificateSigning } from './usePdfCertificateSigning';
import type { PdfDocumentOpen } from './usePdfDocument';
import type { ManageSignaturesDialogProps } from './usePdfSignTool';
import { usePdfTimeStamping } from './usePdfTimeStamping';
import { usePdfVerificationAdding } from './usePdfVerificationAdding';

type Ready = Pick<
  Extract<PdfDocumentOpen, { phase: 'ready' }>,
  'binding' | 'storedFile' | 'pages' | 'engine' | 'form'
>;

export function usePdfSurfaceSigning({
  ready,
  marking,
  participant,
  stored,
  tabId,
  readPicture,
  kept,
}: {
  ready: Ready | null;
  // Whether this person may mark the open PDF now (Reviewing, a session that reviews).
  marking: boolean;
  // Whether they sign as a Participant, whose signed file the room checks.
  participant: boolean;
  // Where a signed file goes: the room, or This Browser's.
  stored: PdfStoredRoom;
  tabId: string;
  readPicture: ReadPicture;
  // The kept signatures the Sign control holds, and their pictures as drawn.
  kept: Pick<ManageSignaturesDialogProps, 'kept' | 'pictures' | 'ownerId'>;
}) {
  const timeStampAuthority = usePdfTimeStampAuthority();
  const { kept: stamps, pictures, ownerId } = kept;
  const keptGraphics = useMemo(
    () => ({
      stamps,
      pictures,
      read: (stamp: CustomStampRecord) => customStampPicture(ownerId, stamp),
    }),
    [stamps, pictures, ownerId],
  );
  const deps = useMemo(
    (): PdfSigningDeps | null =>
      ready && marking
        ? {
            ...stored,
            tabId,
            doc: ready.binding.doc,
            storedFile: ready.storedFile,
            pages: ready.pages.length,
            engine: ready.engine,
            readPicture,
            isSaved: ready.binding.isSaved,
            participant,
          }
        : null,
    [ready, marking, participant, stored, readPicture, tabId],
  );
  const certificateSigning = usePdfCertificateSigning({
    deps,
    lockable: ready?.form === 'fields',
    kept: keptGraphics,
    timeStampAuthority,
  });
  const timeStamping = usePdfTimeStamping({ deps, timeStampAuthority });
  const verificationAdding = usePdfVerificationAdding({ deps, timeStampAuthority });
  const certificatePlace = usePdfCertificatePlace({
    signing: certificateSigning.signing,
    engine: ready?.engine ?? null,
  });
  return { certificateSigning, timeStamping, certificatePlace, verificationAdding };
}
