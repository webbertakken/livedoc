'use client';

// The look of each place of the file's own fields (docs/specs/035-pdf-documents/building-fields.md "A field of the
// file": Look), as the stored file has it: asked of the engine each time building turns on, which reads it once a file
// through the writer; none until read, and none where the reading failed.
import { useEffect, useState } from 'react';
import type { FileFieldLook, FileFieldPlaceId, PdfEngine } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';

export type PdfFileFieldLooks = ReadonlyMap<FileFieldPlaceId, FileFieldLook>;

const NONE: PdfFileFieldLooks = new Map();

export function usePdfFileFieldLooks({
  engine,
  building,
}: {
  engine: Pick<PdfEngine, 'fileFieldLooks'> | null;
  // Whether fields are being built now: the looks are read only then.
  building: boolean;
}): PdfFileFieldLooks {
  const [read, setRead] = useState<{ engine: unknown; looks: PdfFileFieldLooks }>({
    engine: null,
    looks: NONE,
  });

  useEffect(() => {
    if (!building || !engine) return;
    let cancelled = false;
    void engine.fileFieldLooks().then(
      (looks) => {
        if (!cancelled) setRead({ engine, looks });
      },
      () => {
        debugLog('[pdf] file-field-looks-failed');
        if (!cancelled) setRead({ engine, looks: NONE });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [building, engine]);

  return read.engine === engine ? read.looks : NONE;
}
