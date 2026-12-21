'use client';

// A download of a PDF with recognised words (docs/specs/035-pdf-documents/scans.md "Writing it into the file"): they
// are in LiveDoc only, so where a page standing holds some, the download asks first whether to include them, for
// that download alone; where none does, it downloads at once.
import { useCallback, useState } from 'react';
import type * as Y from 'yjs';
import { recognisedPagesOf } from './download-pdf';
import type { PdfDownloadAs } from './usePdfDownload';

export type PdfDownloadRecognised = {
  /** The download being asked about; null where none is. */
  readonly asking: PdfDownloadAs | null;
  /** Download as asked: at once, or once the question is answered. */
  readonly download: (as?: PdfDownloadAs) => void;
  /** The answer: whether that download includes the recognised words. */
  readonly answer: (include: boolean) => void;
  readonly cancel: () => void;
};

export function usePdfDownloadRecognised({
  doc,
  download,
}: {
  doc: Y.Doc | null;
  download: (as: PdfDownloadAs, recognised: boolean) => Promise<void>;
}): PdfDownloadRecognised {
  const [asking, setAsking] = useState<PdfDownloadAs | null>(null);
  const start = useCallback(
    (as: PdfDownloadAs = 'pdf') => {
      if (recognisedPagesOf(doc) > 0) setAsking(as);
      else void download(as, false);
    },
    [doc, download],
  );
  const answer = useCallback(
    (include: boolean) => {
      if (!asking) return;
      setAsking(null);
      void download(asking, include);
    },
    [asking, download],
  );
  const cancel = useCallback(() => setAsking(null), []);
  return { asking, download: start, answer, cancel };
}
