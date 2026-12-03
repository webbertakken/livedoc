'use client';

// A text document's conversion, as a person's choice (docs/specs/034-text-documents/standard-mapping.md "Conversion",
// files-and-print.md "Downloading"): the dialog lists what the other format cannot hold, read here from the live
// state, and only then converts (one undo step) or downloads a converted copy. The document's own format downloads
// without asking.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type * as Y from 'yjs';
import type { TextDocumentFormat } from '@livedoc/document';
import {
  TextDocumentState,
  type ConversionLoss,
  type ConversionPurpose,
  isTextDocumentFileType,
  type TextDocumentDownloadType,
  type TextDocumentFileType,
} from '@livedoc/text-documents';
import { lazyPart } from '@/lib/lazy-part';
import { useLatest } from '@/hooks/ui/useLatest';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import type { TextDocumentConversion } from '@/lib/text-document/text-document-conversion';
import { conversionCode } from '@/lib/text-document/conversion-run';

// Drawn only when asked for: loaded on first use (performance.md "Loaded on first use").
const OfficeConversionDialog = lazyPart('OfficeConversionDialog', () =>
  import('@/components/office/OfficeConversionDialog').then((m) => m.OfficeConversionDialog),
);

export const CONVERT_FAILED = 'The document could not be converted. Try again.';
export const NOT_READY = 'The document is still loading. Try again in a moment.';

const FORMAT_OF: Record<TextDocumentFileType, TextDocumentFormat> = {
  odt: 'odf',
  fodt: 'odf',
  docx: 'ooxml',
};

type Open = {
  readonly purpose: ConversionPurpose;
  readonly to: TextDocumentFormat;
  readonly type: TextDocumentFileType;
  readonly losses: readonly ConversionLoss[];
  // The dialog's words, from the conversion's code (loaded on first use, as the dialog opens).
  readonly title: string;
  readonly lead: string;
  readonly lines: ReturnType<typeof import('@livedoc/text-documents').conversionLines>;
};

export type TextDocumentConversionDeps = {
  readonly format: TextDocumentFormat;
  /** The live state, null until it is loaded. */
  readonly doc: () => Y.Doc | null;
  /** The body's undo manager, null until the writing is bound. */
  readonly undoManager: () => Y.UndoManager | null;
  /** Names the tab's format; null where the person may not convert. */
  readonly setFormat: ((format: TextDocumentFormat) => void) | null;
  readonly download: (type: TextDocumentDownloadType) => Promise<void> | void;
  readonly setProblem: (problem: string | null) => void;
};

export function useTextDocumentConversion(deps: TextDocumentConversionDeps): {
  /** Downloads `type`: at once in the document's own format, after the dialog in the other. */
  readonly download: (type: TextDocumentDownloadType) => void;
  /** Opens the dialog to convert to the other format; nothing where the person may not convert. */
  readonly convert: (() => void) | null;
  readonly dialog: ReactNode;
} {
  const [open, setOpen] = useState<Open | null>(null);
  // The conversion's code once in: asked for as the dialog opens, so a confirm finds it.
  const loadedCode = useRef<typeof import('@/lib/text-document/conversion-code') | null>(null);
  const live = useLatest(deps);
  // The conversion follows the body's undo manager for as long as both live: an undo after it flips the format back.
  const held = useRef<{
    doc: Y.Doc;
    manager: Y.UndoManager;
    conversion: TextDocumentConversion;
  } | null>(null);
  useEffect(
    () => () => {
      held.current?.conversion.destroy();
      held.current = null;
    },
    [],
  );

  // Stable while whether the person may convert stays: the title row's actions hold them.
  const canConvert = deps.setFormat !== null;
  const doors = useMemo(() => {
    const ask = async (purpose: ConversionPurpose, type: TextDocumentFileType) => {
      const { doc, format, setProblem } = live.current;
      if (!doc()) {
        setProblem(NOT_READY);
        debugLog('[text-document] conversion refused', { reason: 'not loaded' });
        return;
      }
      // Code that cannot load is said as a conversion that failed (logged by lazyModule).
      const code = await conversionCode.get().catch(() => null);
      const state = doc();
      if (!code || !state) {
        setProblem(code ? NOT_READY : CONVERT_FAILED);
        return;
      }
      loadedCode.current = code;
      const to = FORMAT_OF[type];
      const losses = code.conversionLosses(TextDocumentState.document(state, format), to);
      setProblem(null);
      setOpen({
        purpose,
        to,
        type,
        losses,
        title: code.conversionTitle(purpose, to),
        lead: code.conversionLead(to, losses),
        lines: code.conversionLines(losses),
      });
    };
    return {
      download: (type: TextDocumentDownloadType) => {
        // An export, or the document's own format, downloads at once; the other format asks first.
        if (!isTextDocumentFileType(type) || FORMAT_OF[type] === live.current.format)
          void live.current.download(type);
        else void ask('download', type);
      },
      convert: canConvert
        ? () => void ask('convert', live.current.format === 'odf' ? 'docx' : 'odt')
        : null,
    };
  }, [canConvert, live]);

  const conversionFor = (doc: Y.Doc, manager: Y.UndoManager): TextDocumentConversion => {
    const now = held.current;
    if (now && now.doc === doc && now.manager === manager) return now.conversion;
    now?.conversion.destroy();
    const code = loadedCode.current;
    if (!code) throw new Error('the conversion code is not in');
    const conversion = code.textDocumentConversion(doc, manager, (format) =>
      live.current.setFormat?.(format),
    );
    held.current = { doc, manager, conversion };
    return conversion;
  };

  const confirm = () => {
    if (!open) return;
    setOpen(null);
    const { doc, undoManager, format, download, setProblem } = live.current;
    if (open.purpose === 'download') {
      void download(open.type);
      return;
    }
    const state = doc();
    const manager = undoManager();
    if (!state || !manager) {
      setProblem(NOT_READY);
      debugLog('[text-document] convert failed', { reason: 'not bound' });
      return;
    }
    const started = performance.now();
    try {
      const losses = conversionFor(state, manager).convert(format, open.to);
      track('Document', 'Changed', 'TextDocumentConverted');
      debugLog('[text-document] converted', {
        from: format,
        to: open.to,
        losses: losses.length,
        ms: Math.round(performance.now() - started),
      });
    } catch (error) {
      setProblem(CONVERT_FAILED);
      debugLog('[text-document] convert failed', { error: String(error) });
    }
  };

  const view = open
    ? {
        phase: 'listed' as const,
        title: open.title,
        action: open.purpose === 'convert' ? 'Convert' : 'Download',
        lead: open.lead,
        lines: open.lines,
      }
    : null;

  return {
    ...doors,
    dialog: (
      <OfficeConversionDialog
        view={view}
        onConfirm={confirm}
        onRetry={() => setOpen(null)}
        onCancel={() => setOpen(null)}
      />
    ),
  };
}
