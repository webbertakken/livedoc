'use client';

// The look of each place of the file's own fields (docs/specs/035-pdf-documents/building-fields.md "A field of the
// file": Look), as the stored file has it: asked of the engine each time building turns on, which reads it once a file
// through the writer; none until read, and none where the reading failed.
import { useEffect, useState } from 'react';
import type { FileFieldPlaceId, FileFieldProperties, PdfEngine } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';

export type PdfFileFieldProperties = ReadonlyMap<FileFieldPlaceId, FileFieldProperties>;

const NONE: PdfFileFieldProperties = new Map();

export function usePdfFileFieldProperties({
  engine,
  building,
}: {
  engine: Pick<PdfEngine, 'fileFieldProperties'> | null;
  // Whether fields are being built now: the looks are read only then.
  building: boolean;
}): PdfFileFieldProperties {
  const [read, setRead] = useState<{ engine: unknown; looks: PdfFileFieldProperties }>({
    engine: null,
    looks: NONE,
  });

  useEffect(() => {
    if (!building || !engine) return;
    let cancelled = false;
    void engine.fileFieldProperties().then(
      (looks) => {
        if (!cancelled) setRead({ engine, looks });
      },
      () => {
        debugLog('[pdf] file-field-properties-failed');
        if (!cancelled) setRead({ engine, looks: NONE });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [building, engine]);

  return read.engine === engine ? read.looks : NONE;
}
