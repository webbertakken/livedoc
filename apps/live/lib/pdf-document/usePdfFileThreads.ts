'use client';

// The comment threads a PDF's stored file holds (docs/specs/035-pdf-documents/comments.md "In the file"): read by the
// engine once a file, no page drawn, and read again when the stored file is replaced. None while nothing is open, and
// none where the engine could not read them, said in the log.
import { useEffect, useState } from 'react';
import type { BlobKey } from '@livedoc/document';
import type { FileThread, PdfEngine } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';

const NONE: readonly FileThread[] = [];

export function usePdfFileThreads(
  engine: Pick<PdfEngine, 'fileThreads'> | null,
  storedFile: BlobKey | null,
): readonly FileThread[] {
  const [read, setRead] = useState<{ file: BlobKey; threads: readonly FileThread[] } | null>(null);
  useEffect(() => {
    if (!engine || !storedFile) return undefined;
    let current = true;
    engine.fileThreads().then(
      (threads) => {
        if (current) setRead({ file: storedFile, threads });
      },
      (error: unknown) => debugLog('[pdf] threads-read failed', String(error)),
    );
    return () => {
      current = false;
    };
  }, [engine, storedFile]);
  return read && read.file === storedFile ? read.threads : NONE;
}
