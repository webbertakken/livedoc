'use client';

// Field data on a PDF's surface (docs/specs/035-pdf-documents/fields.md "Field data", "Share roles"): Export field
// data, from Tools > Fill in and File > Download, asks the format, then writes every field's value as shown now, read
// from the engine so a Viewer exports too; Import field data, for a session that fills, reads a chosen XFDF or FDF file
// and sets the values its fields take as one undo step made at the page in view, by who imported them. Each says how
// it went.
import { useCallback, useMemo, useState } from 'react';
import { downloadFileName } from '@livedoc/office-packages';
import {
  FieldData,
  PDF_FIELD_DATA_MAX_BYTES,
  type FieldDataFormat,
  type FieldDataRefusal,
  type PageField,
} from '@livedoc/pdf-documents';
import { useToast } from '@/hooks/ui/useToast';
import { debugLog } from '@/lib/debug-log';
import { downloadBlob } from '@/lib/download-blob';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { pickFile } from '@/lib/pick-file';
import { track } from '@/lib/telemetry';
import { UNTITLED_PDF } from './open-pdf-file';
import {
  fieldDataEntries,
  fieldDataRefusedCopy,
  importedFieldsCopy,
  PDF_FIELD_DATA_COPY,
  valuesToImport,
} from './pdf-field-data';
import { fillAsOneStep, filledValues } from './pdf-field-fill';
import {
  DOWNLOAD_FIELD_DATA,
  FILL_IN_EXPORT_FIELD_DATA,
  FILL_IN_IMPORT_FIELD_DATA,
} from './pdf-menus';
import type { PdfDocumentOpen } from './usePdfDocument';
import type { PdfFormFields } from './usePdfFormFields';

type Ready = Extract<PdfDocumentOpen, { phase: 'ready' }>;

/** The files Import field data offers: XFDF, FDF, and XFDF named as XML. */
export const FIELD_DATA_ACCEPT = '.xfdf,.fdf,.xml,application/vnd.adobe.xfdf,application/vnd.fdf';

export type PdfFieldDataExporting = {
  /** Whether the format is being asked. */
  readonly asking: boolean;
  readonly exportAs: (format: FieldDataFormat) => void;
  readonly cancel: () => void;
};

export function usePdfFieldData({
  ready,
  fields,
  filling,
  documentName,
  author,
  authorKey,
  page,
}: {
  ready: Ready | null;
  // Every page's fields as read for filling; null until read.
  fields: PdfFormFields | null;
  // Whether this session fills fields now: Import field data is offered only then.
  filling: boolean;
  documentName: string;
  author: string;
  authorKey: string | null;
  // The page in view, by its index: where the import's step is made.
  page: number;
}): { readonly actions: OfficeActions; readonly exporting: PdfFieldDataExporting } {
  const toast = useToast();
  const [asking, setAsking] = useState(false);

  const exportAs = useCallback(
    (format: FieldDataFormat) => {
      setAsking(false);
      if (!ready) return;
      void (async () => {
        try {
          const pages: PageField[][] = [];
          for (let index = 0; index < ready.pages.length; index += 1)
            pages.push([...(await ready.engine.fields(index))]);
          const entries = fieldDataEntries(pages, filledValues(ready.binding.doc));
          if (entries.length === 0) return toast.info(PDF_FIELD_DATA_COPY.noValues);
          const pdf = downloadFileName(documentName, 'pdf', UNTITLED_PDF);
          const bytes = FieldData.write(entries, format, pdf);
          downloadBlob(
            new Blob([bytes], {
              type: format === 'xfdf' ? 'application/vnd.adobe.xfdf' : 'application/vnd.fdf',
            }),
            downloadFileName(documentName, format, UNTITLED_PDF),
          );
          debugLog(`[pdf] field-data-exported as=${format} count=${entries.length}`);
          track('Pdf', 'Exported', 'FieldData');
        } catch (error) {
          debugLog(`[pdf] field-data-export-failed reason=${String(error)}`);
          toast.error(PDF_FIELD_DATA_COPY.failed);
        }
      })();
    },
    [ready, documentName, toast],
  );

  const importFrom = useCallback(
    async (file: File) => {
      if (!ready || !fields) return;
      const refuse = (reason: FieldDataRefusal | 'size') => {
        debugLog(`[pdf] field-data-import-refused reason=${reason}`);
        toast.error(fieldDataRefusedCopy(reason));
      };
      if (file.size > PDF_FIELD_DATA_MAX_BYTES) return refuse('size');
      let bytes: Uint8Array;
      try {
        bytes = new Uint8Array(await file.arrayBuffer());
      } catch {
        return refuse('format');
      }
      const read = FieldData.read(bytes);
      if (!read.ok) return refuse(read.refusal);
      const { set, skipped } = valuesToImport(
        fields,
        filledValues(ready.binding.doc),
        read.entries,
      );
      const at = ready.pages[Math.min(page, ready.pages.length - 1)];
      if (at && set.length > 0)
        fillAsOneStep({ ready, page: at, values: set, by: author, byKey: authorKey });
      debugLog(`[pdf] field-data-imported count=${set.length} skipped=${skipped.length}`);
      if (set.length > 0) track('Pdf', 'Imported', 'FieldData');
      toast.success(importedFieldsCopy(set.length, skipped));
    },
    [ready, fields, page, author, authorKey, toast],
  );

  const actions: OfficeActions = useMemo(() => {
    if (!ready) return {};
    const ask = { run: () => setAsking(true) };
    return {
      [DOWNLOAD_FIELD_DATA]: ask,
      [FILL_IN_EXPORT_FIELD_DATA]: ask,
      ...(filling
        ? {
            [FILL_IN_IMPORT_FIELD_DATA]: {
              run: () => void pickFile(FIELD_DATA_ACCEPT).then((file) => file && importFrom(file)),
              disabled: !fields,
            },
          }
        : {}),
    };
  }, [ready, filling, fields, importFrom]);

  const cancel = useCallback(() => setAsking(false), []);
  const exporting = useMemo(() => ({ asking, exportAs, cancel }), [asking, exportAs, cancel]);
  return { actions, exporting };
}
