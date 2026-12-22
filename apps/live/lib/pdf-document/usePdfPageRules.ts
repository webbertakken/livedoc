'use client';

// Each page's lines and boxes (docs/specs/035-pdf-documents/fields.md "The page's lines and boxes"), asked of the
// engine once a page, as a fill mark is first pressed on it or a line or shape is first drawn there, and kept for the
// engine they were read from; null where they could not be read.
import { useCallback, useRef } from 'react';
import type { PageRules, PdfEngine } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';

/** What a page's rules are asked of: the page at `index`. */
export type PdfRulesOf = (index: number) => Promise<PageRules | null>;

export function usePdfPageRules(engine: Pick<PdfEngine, 'pageRules'> | null): PdfRulesOf {
  const read = useRef<{ by: typeof engine; pages: Map<number, Promise<PageRules | null>> }>({
    by: null,
    pages: new Map(),
  });

  return useCallback(
    (index) => {
      if (read.current.by !== engine) read.current = { by: engine, pages: new Map() };
      const kept = read.current.pages.get(index);
      if (kept) return kept;
      const asked = engine
        ? engine.pageRules(index).catch((error: unknown) => {
            debugLog(`[pdf] page-rules-failed page=${index + 1} ${String(error)}`);
            return null;
          })
        : Promise.resolve(null);
      read.current.pages.set(index, asked);
      return asked;
    },
    [engine],
  );
}
