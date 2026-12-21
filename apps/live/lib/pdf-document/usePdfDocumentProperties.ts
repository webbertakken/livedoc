'use client';

// File > Properties on a PDF's surface (docs/specs/035-pdf-documents/document-tools.md "Properties", "Description"):
// everyone who reads the document opens it; the file's properties are read from the engine as it opens, the live
// changes over them. An Editor in Editing changes the four and the custom ones, Apply making what changed one undo
// step; everyone else reads them.
import { useCallback, useMemo, useRef, useState } from 'react';
import type {
  InitialView,
  InitialViewSet,
  PdfFontsRead,
  PdfPropertiesRead,
  PdfSizeRead,
  PdfXmpRead,
  PropertiesShown,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { DOCUMENT_PROPERTIES } from './pdf-menus';
import {
  applyPdfProperties,
  PDF_PROPERTIES_COPY,
  pdfPropertiesFacts,
  pdfInitialViewShown,
  pdfPropertiesShown,
} from './pdf-document-properties';
import type { PdfSecurityShown } from './pdf-properties-tabs';
import type { PdfDocumentOpen } from './usePdfDocument';

type Ready = Extract<PdfDocumentOpen, { phase: 'ready' }>;

/** What Properties shows: closed, the file being read, unread, or its properties with the live changes over them. */
export type PdfPropertiesView =
  | { readonly phase: 'closed' }
  | { readonly phase: 'reading' }
  | { readonly phase: 'failed' }
  | {
      readonly phase: 'ready';
      readonly read: PdfPropertiesRead;
      /** The properties as shown when it opened: what Apply compares with. */
      readonly shown: PropertiesShown;
      /** The initial view as shown when it opened. */
      readonly initialView: InitialView;
      readonly facts: readonly (readonly [string, string])[];
    };

export type PdfDocumentProperties = {
  readonly actions: OfficeActions;
  readonly view: PdfPropertiesView;
  /** Whether the four and the custom ones may be changed: an Editor's, in Editing. */
  readonly editable: boolean;
  /** What the last Apply said, for the polite announcement. */
  readonly said: string;
  readonly open: () => void;
  readonly apply: (after: PropertiesShown, view?: InitialViewSet) => void;
  readonly close: () => void;
  /** Security, as its tab is first chosen: the engine's read, with the permissions and how many signatures. */
  readonly readSecurity: () => Promise<PdfSecurityShown | null>;
  /** Fonts, as its tab is first chosen. */
  readonly readFonts: () => Promise<PdfFontsRead | null>;
  /** Size, as its tab is first chosen. */
  readonly readSize: () => Promise<PdfSizeRead | null>;
  /** Additional metadata, as it is first opened: the stored file's XMP as a tree. */
  readonly readXmp: () => Promise<PdfXmpRead | null>;
};

export function usePdfDocumentProperties({
  ready,
  editing,
  name,
}: {
  ready: Ready | null;
  // An Editor in Editing.
  editing: boolean;
  // The document's name in LiveDoc: the file's name, never its Title.
  name: string;
}): PdfDocumentProperties {
  const [view, setView] = useState<PdfPropertiesView>({ phase: 'closed' });
  const [said, setSaid] = useState('');
  // Which opening a read answers: one that lands after Close, or after a later opening, is dropped.
  const asked = useRef(0);

  const open = useCallback(() => {
    if (!ready) return;
    const ask = (asked.current += 1);
    setView({ phase: 'reading' });
    ready.engine.documentProperties().then(
      (read) => {
        if (asked.current !== ask) return;
        if (!read) {
          setView({ phase: 'failed' });
          return;
        }
        const first = ready.pages[0];
        setView({
          phase: 'ready',
          read,
          shown: pdfPropertiesShown(ready.binding.doc, read),
          initialView: pdfInitialViewShown(ready.binding.doc, read),
          facts: pdfPropertiesFacts(read, {
            name,
            firstPage: first ?? null,
            pages: ready.pages.length,
            bytes: ready.bytes,
            version: ready.version,
          }),
        });
      },
      (error: unknown) => {
        debugLog('[pdf] properties-failed', String(error));
        if (asked.current === ask) setView({ phase: 'failed' });
      },
    );
  }, [ready, name]);

  const close = useCallback(() => {
    asked.current += 1;
    setView({ phase: 'closed' });
  }, []);

  const apply = useCallback(
    (after: PropertiesShown, initialView?: InitialViewSet) => {
      if (!ready || !editing || view.phase !== 'ready' || !ready.pages[0]) return;
      const changed = applyPdfProperties(
        { doc: ready.binding.doc, undo: ready.undo, page: ready.pages[0].name },
        view.read,
        view.shown,
        after,
        initialView,
      );
      if (changed) setSaid(PDF_PROPERTIES_COPY.applied);
      close();
    },
    [ready, editing, view, close],
  );

  const actions: OfficeActions = useMemo(
    () => (ready ? { [DOCUMENT_PROPERTIES]: { run: open } } : {}),
    [ready, open],
  );

  const readSecurity = useCallback(async (): Promise<PdfSecurityShown | null> => {
    if (!ready) return null;
    const [read, signatures] = await Promise.all([
      ready.engine.documentSecurity(),
      ready.engine.signatures(),
    ]);
    return read ? { ...read, permissions: ready.permissions, signatures: signatures.length } : null;
  }, [ready]);
  const readFonts = useCallback(async () => (ready ? ready.engine.documentFonts() : null), [ready]);
  const readSize = useCallback(async () => (ready ? ready.engine.documentSize() : null), [ready]);
  const readXmp = useCallback(async () => (ready ? ready.engine.documentXmp() : null), [ready]);

  return {
    actions,
    view,
    editable: editing,
    said,
    open,
    apply,
    close,
    readSecurity,
    readFonts,
    readSize,
    readXmp,
  };
}
