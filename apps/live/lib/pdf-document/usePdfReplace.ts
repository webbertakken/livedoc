'use client';

// Find and replace's Replace row (docs/specs/035-pdf-documents/editing-text.md "Find and replace"): what replaces, and
// Replace and Replace all. Replace changes the current match, as Find found it, where its box's words still hold it,
// then goes on past what it put; Replace all reads every page, writes every replacement as one live change and one
// step of undo, and says how many it replaced and what it skipped. Each says once which faces its replacements need.
// Words that changed while a Replace all read the pages are never written over: nothing is replaced, and it says so.
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BoxReplace, type PdfChangeRefusal, type PdfEngine } from '@livedoc/pdf-documents';
import { useToast } from '@/hooks/ui/useToast';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import {
  boxEditOf,
  planReplaceAll,
  replaceIn,
  stillStanding,
  type PdfReplaceFaces,
  type PdfReplaceSource,
} from './pdf-replace';
import {
  PDF_REPLACE_FULL,
  PDF_REPLACE_TOO_MANY,
  pdfReplaceFacesNotices,
  pdfReplacedMessage,
} from './pdf-replace-messages';
import { textEditKey } from './pdf-text-edit-changes';
import type { PdfFind } from './usePdfFind';
import type { PdfTextEdits } from './usePdfTextEdits';

/** What a person sees where the words changed while a Replace all read the pages. */
export const PDF_REPLACE_CHANGED =
  'The text changed while it was being replaced. Nothing was replaced. Try again.';
/** What a person sees where the engine could not lay the boxes out. */
export const PDF_REPLACE_FAILED = 'The text couldn’t be replaced. Try again.';

export type PdfReplace = {
  readonly replacement: string;
  setReplacement: (replacement: string) => void;
  /** Whether a Replace or a Replace all is under way: neither starts again until it ends. */
  readonly busy: boolean;
  replace: () => Promise<void>;
  replaceAll: () => Promise<void>;
};

/**
 * Where the boxes' words are read while they may be replaced: the open file's engine and the edits as they stand;
 * null without a file, or where `allowed` says no (Editing, with page text this person's to change).
 */
export function usePdfReplaceSource(
  ready: { readonly engine: PdfReplaceEngine; readonly pages: readonly unknown[] } | null,
  edits: Pick<PdfTextEdits, 'texts' | 'formats' | 'added' | 'claims'>,
  allowed: boolean,
): PdfReplaceSource | null {
  const { texts, formats, added, claims } = edits;
  const engine = ready?.engine ?? null;
  const pages = ready?.pages.length ?? 0;
  return useMemo(
    () =>
      engine && allowed
        ? {
            pages,
            // editing-text.md "Split and Join": the boxes as the page shows them, grouped by hand and edited.
            pageTextBoxes: (index) => engine.pageTextBoxes(index, claims.get(index) ?? []),
            pageText: (index) => engine.pageText(index),
            layTextBox: (edit) => engine.layTextBox(edit),
            words: { texts, formats, added },
          }
        : null,
    [engine, pages, allowed, texts, formats, added, claims],
  );
}

type PdfReplaceEngine = Pick<PdfEngine, 'pageTextBoxes' | 'pageText' | 'layTextBox'>;

export function usePdfReplace({
  find,
  source,
  edits,
}: {
  find: Pick<PdfFind, 'progress' | 'current' | 'query' | 'options' | 'resume'>;
  // The boxes' words; null where this person may not replace them.
  source: PdfReplaceSource | null;
  edits: Pick<PdfTextEdits, 'rewrite'>;
}): PdfReplace {
  const toast = useToast();
  const [replacement, setReplacement] = useState('');
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  // The words as they stand now, read after the engine answers: what a replacing must not write over.
  const latest = useRef(source);
  useLayoutEffect(() => {
    latest.current = source;
  });

  const written = useCallback((refusal: PdfChangeRefusal | 'pdf_unwritable' | null) => {
    if (refusal) debugLog(`[pdf] replace-failed reason=${refusal}`);
    return refusal === null;
  }, []);

  const tellFaces = useCallback(
    (faces: PdfReplaceFaces) => {
      for (const notice of pdfReplaceFacesNotices(faces)) toast.info(notice);
    },
    [toast],
  );

  /** Runs one replacing at a time, any failure logged and said. */
  const once = useCallback(
    async (act: (from: PdfReplaceSource) => Promise<void>) => {
      if (!source || running.current) return;
      running.current = true;
      setBusy(true);
      try {
        await act(source);
      } catch (error: unknown) {
        debugLog('[pdf] replace-failed reason=engine', error);
        toast.error(PDF_REPLACE_FAILED);
      } finally {
        running.current = false;
        setBusy(false);
      }
    },
    [source, toast],
  );

  const replace = useCallback(
    () =>
      once(async (from) => {
        const at = find.current ?? 0;
        const result = find.progress?.results[at];
        if (result?.kind !== 'box') return;
        const { page, box, span } = result;
        const key = textEditKey(page, box);
        const words = from.words.texts.get(key) ?? box.runs;
        // The words changed since the search: the match must still lie where it was found.
        const spans = BoxReplace.spans(words, find.query, find.options);
        if (!spans.some(([start, end]) => start === span[0] && end === span[1])) {
          debugLog(`[pdf] replace-failed reason=moved`);
          return;
        }
        const found = {
          page,
          box,
          words,
          format: from.words.formats.get(key),
          spans: [span],
          changed: from.words.texts.has(key),
        };
        const before = await from.layTextBox(boxEditOf(found, words));
        const replaced = await replaceIn(from, found, [span], replacement, before);
        if (!replaced) {
          toast.info(PDF_REPLACE_FULL);
          return;
        }
        const planned = [{ page, box, text: replaced.words, was: words }];
        if (!latest.current || !stillStanding(latest.current.words, planned)) {
          debugLog(`[pdf] replace-failed reason=changed`);
          toast.warning(PDF_REPLACE_CHANGED);
          return;
        }
        if (!written(edits.rewrite(planned))) return;
        track('Pdf', 'Changed', 'Text.ReplacedOne');
        find.resume({ at, key, from: span[0] + replacement.length });
        tellFaces(replaced.faces);
      }),
    [once, find, replacement, edits, written, tellFaces, toast],
  );

  const replaceAll = useCallback(
    () =>
      once(async (from) => {
        if (find.query.trim().length === 0) return;
        const started = performance.now();
        const plan = await planReplaceAll(from, find.query, replacement, find.options);
        if (plan.tooMany) {
          debugLog(`[pdf] replace-all-refused reason=too-many count=${plan.count}`);
          toast.info(PDF_REPLACE_TOO_MANY);
          return;
        }
        if (!latest.current || !stillStanding(latest.current.words, plan.words)) {
          debugLog(`[pdf] replace-failed reason=changed`);
          toast.warning(PDF_REPLACE_CHANGED);
          return;
        }
        if (plan.words.length > 0 && !written(edits.rewrite(plan.words))) return;
        const { scans, pictures, unreadable, full } = plan.skipped;
        debugLog(
          `[pdf] replace-all count=${plan.count} boxes=${plan.words.length} scans=${scans} ` +
            `skipped=${pictures + unreadable + full} ms=${Math.round(performance.now() - started)}`,
        );
        if (plan.count > 0) track('Pdf', 'Changed', 'ReplaceAll');
        toast.success(pdfReplacedMessage(plan.count, plan.skipped));
        tellFaces(plan.faces);
      }),
    [once, find, replacement, edits, written, tellFaces, toast],
  );

  return { replacement, setReplacement, busy, replace, replaceAll };
}
