'use client';

// A PDF's scanned pages and their recognised words (docs/specs/035-pdf-documents/scans.md "Knowing a scanned page",
// "What recognition gives"): each page judged once by the engine, by its name, a few pages an ask so the pages are
// drawn between; and the live changes' recognised words, read again whenever anyone's recognition lands. A page
// waits to be recognised while it is a scan with no text and no words recognised.
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type * as Y from 'yjs';
import {
  PDF_SCAN_PAGES_ASKED,
  PageScan,
  PdfLiveChanges,
  type PageName,
  type PdfEngine,
  type RecognisedPage,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';

export type PdfScans = {
  /** Each page judged so far, by its name. */
  readonly scans: ReadonlyMap<PageName, PageScan>;
  /** The live changes' recognised words, by page name. */
  readonly recognised: ReadonlyMap<PageName, RecognisedPage>;
  /** The pages, in order, that are scans with no text and nothing recognised. */
  readonly waiting: readonly PageName[];
};

const NONE: ReadonlyMap<never, never> = new Map<never, never>();
const NO_STORE = { subscribe: () => () => {}, get: () => NONE };

/** The live changes' recognised words as a store: read again only when the root changes. */
function recognisedStore(doc: Y.Doc) {
  const root = doc.getMap('recognised');
  let held: ReadonlyMap<PageName, RecognisedPage> | null = null;
  return {
    subscribe: (listener: () => void) => {
      const changed = () => {
        held = null;
        listener();
      };
      root.observe(changed);
      return () => root.unobserve(changed);
    },
    get: () => (held ??= PdfLiveChanges.recognised(doc)),
  };
}

export function usePdfScans(
  engine: Pick<PdfEngine, 'pageScans'> | null,
  pages: readonly { readonly name: PageName }[] | null,
  doc: Y.Doc | null,
): PdfScans {
  // Held with what they were read from, so a new file starts afresh.
  const [judged, setJudged] = useState<{
    engine: unknown;
    scans: ReadonlyMap<PageName, PageScan>;
  }>({ engine: null, scans: NONE });
  const store = useMemo(() => (doc ? recognisedStore(doc) : NO_STORE), [doc]);
  const recognisedPages = useSyncExternalStore(store.subscribe, store.get, store.get);
  const scans = judged.engine === engine ? judged.scans : NONE;

  useEffect(() => {
    if (!engine || !pages) return;
    let stopped = false;
    const known = judged.engine === engine ? judged.scans : NONE;
    const asked = pages.flatMap(({ name }, index) => (known.has(name) ? [] : [{ name, index }]));
    if (asked.length === 0) return;
    // One batch an ask: what it finds is kept, and the next batch is asked as this effect runs again.
    const batch = asked.slice(0, PDF_SCAN_PAGES_ASKED);
    void engine
      .pageScans(batch.map(({ index }) => index))
      .catch(() => null)
      .then((read) => {
        if (stopped) return;
        if (!read) return debugLog(`[pdf] page-scans-failed pages=${batch.length}`);
        const found = new Map(known);
        // A page the engine could not read is kept as no scan, so it is not asked again.
        batch.forEach(({ name }, nth) =>
          found.set(name, read[nth] ?? { scan: false, text: false, dpi: 0 }),
        );
        setJudged({ engine, scans: found });
      });
    return () => {
      stopped = true;
    };
  }, [engine, pages, judged]);

  const waiting = useMemo(
    () =>
      (pages ?? []).flatMap(({ name }) =>
        PageScan.asksRecognition(scans.get(name) ?? null) && !recognisedPages.has(name)
          ? [name]
          : [],
      ),
    [pages, scans, recognisedPages],
  );
  return { scans, recognised: recognisedPages, waiting };
}
