'use client';

// Tools > Redact > Mark pages… (docs/specs/035-pdf-documents/redaction-and-protection.md "Marking", "A redaction
// mark"): an Editor's, in Editing. It opens the dialog "Mark pages for redaction"; Mark gives each page chosen one
// redaction mark over the page as shown, holding the text under it, all of them one step of undo. Marks past the
// document's limit are refused whole.
import { useCallback, useMemo, useRef, useState } from 'react';
import { PageText, type PdfEngine } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import { REDACT_MARK_PAGES } from './pdf-menus';
import type { PdfPageTexts } from './pdf-page-texts';
import { useMarkLooks } from './pdf-mark-looks';
import { addPageRedactions, areaCovered, pageShown } from './pdf-redaction-mark';
import { TOO_MANY_MARKS_COPY } from './pdf-surface-copy';
import type { PdfDocumentOpen } from './usePdfDocument';

type Ready = Pick<
  Extract<PdfDocumentOpen, { phase: 'ready' }>,
  'binding' | 'pages' | 'storedFile' | 'undo' | 'storedPages'
> & { engine: Pick<PdfEngine, 'pageMatrix'> };

export type PdfRedactingPages = {
  /** Whether the dialog is open. */
  readonly asking: boolean;
  /** Whether the pages are being read and marked. */
  readonly busy: boolean;
  /** Marks the pages chosen, by index; null for every page. */
  readonly mark: (indexes: readonly number[] | null) => void;
  readonly cancel: () => void;
};

export function usePdfRedactPages({
  ready,
  offered,
  texts,
  author,
  authorKey,
  onProblem,
}: {
  ready: Ready | null;
  /** Whether Mark pages is offered now: an open PDF, in Editing, for an Editor. */
  offered: boolean;
  /** The pages' text, which each mark holds; null where none is read. */
  texts: PdfPageTexts | null;
  author: string;
  authorKey: string | null;
  onProblem: (problem: string | null) => void;
}): { actions: OfficeActions; redactingPages: PdfRedactingPages } {
  // The marks' look: the redaction tool's outline, as a mark made with it has.
  const look = useMarkLooks().redaction;
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  // The marking under way: a second press of Mark while the pages are read is not a second marking.
  const marking = useRef(false);

  const mark = useCallback(
    (indexes: readonly number[] | null) => {
      if (!ready || !offered || marking.current) return;
      const chosen = indexes ?? ready.pages.map((_, index) => index);
      const read = async (index: number) => {
        const page = ready.pages[index];
        const matrix = page ? await ready.engine.pageMatrix(index) : null;
        const area = page && matrix ? pageShown(matrix, page.width, page.height) : null;
        if (!page || !area) return null;
        const text = texts ? await texts.read(index) : null;
        return {
          page: page.name,
          covered: areaCovered(area, text ? PageText.within(text, area) : ''),
        };
      };
      marking.current = true;
      setBusy(true);
      // One page at a time: a long file never holds every page's text at once.
      const readAll = async () => {
        const pages = [];
        for (const index of chosen) {
          const page = await read(index);
          if (page) pages.push(page);
        }
        return pages;
      };
      void readAll()
        .then((pages) => {
          const first = pages[0];
          if (!first) return;
          const made = ready.undo.step({ page: first.page }, () =>
            addPageRedactions(
              ready.binding.doc,
              { blob: ready.storedFile, pages: ready.storedPages.length },
              pages,
              { author, authorKey, now: Date.now(), id: () => crypto.randomUUID() },
              look,
            ),
          );
          if (made.ok) {
            debugLog(`[pdf] mark-added kind=redaction how=page pages=${made.marks.length}`);
            track('Pdf', 'Added', 'RedactionMark.Page');
            onProblem(null);
          } else if (made.reason === 'pdf_too_many_marks') {
            debugLog('[pdf] limit-refused name=pdf_too_many_marks');
            onProblem(TOO_MANY_MARKS_COPY);
          } else debugLog(`[pdf] mark-refused kind=redaction how=page why=${made.reason}`);
        })
        .finally(() => {
          marking.current = false;
          setBusy(false);
          setAsking(false);
        });
    },
    [ready, offered, texts, author, authorKey, look, onProblem],
  );

  const actions = useMemo<OfficeActions>(
    () => (offered && ready ? { [REDACT_MARK_PAGES]: { run: () => setAsking(true) } } : {}),
    [offered, ready],
  );

  return {
    actions,
    redactingPages: {
      asking: asking && offered,
      busy,
      mark,
      cancel: useCallback(() => setAsking(false), []),
    },
  };
}
