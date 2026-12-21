'use client';

// The signatures panel's "Signed an earlier version" (docs/specs/035-pdf-documents/signing.md "Changes after a
// signature"): after a rewrite of a signed file, each version a signing opened that the stored file no longer carries,
// newest first, with View signed version, which opens version history on it. Read once as the panel opens; nothing is
// shown while it reads, where there are none, or where they cannot be read (said in the log).
import { useEffect, useId, useRef, useState } from 'react';
import { debugLog } from '@/lib/debug-log';
import {
  PDF_EARLIER_SIGNED_COPY,
  type PdfEarlierSigned,
} from '@/lib/pdf-document/pdf-earlier-signed';
import { PDF_SIGNATURES_COPY } from '@/lib/pdf-document/pdf-signatures';

const BUTTON =
  'touch-target relative inline-flex h-row items-center gap-2 self-start rounded-full border border-(--office-line) px-3 text-body text-(--office-primary) outline-none hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus)';

/** What the panel reads the rows with, and what a row's View signed version does. */
export type PdfEarlierSignedSource = {
  readonly read: () => Promise<readonly PdfEarlierSigned[]>;
  readonly onView: (versionId: string) => void;
};

export function PdfEarlierSignedVersions({ read, onView }: PdfEarlierSignedSource) {
  const heading = useId();
  const [rows, setRows] = useState<readonly PdfEarlierSigned[]>([]);
  // Read once, as the panel opens: a reader made afresh by each draw of the host never reads again.
  const reader = useRef(read);
  useEffect(() => {
    let live = true;
    const started = performance.now();
    reader.current().then(
      (answer) => {
        debugLog(
          `[pdf] earlier-signed-read rows=${answer.length} ms=${Math.round(performance.now() - started)}`,
        );
        if (live) setRows(answer);
      },
      (error: unknown) => debugLog(`[pdf] earlier-signed-failed error=${String(error)}`),
    );
    return () => {
      live = false;
    };
  }, []);
  if (rows.length === 0) return null;
  return (
    <section
      aria-labelledby={heading}
      data-pdf-earlier-signed=""
      className="flex flex-col gap-1 py-1"
    >
      <h3 id={heading} className="px-2 pt-2 text-supporting font-medium text-(--office-muted)">
        {PDF_EARLIER_SIGNED_COPY.heading}
      </h3>
      <ul className="flex flex-col gap-1">
        {rows.map((row) => (
          <li key={row.id} className="flex flex-col gap-1 rounded-control px-2 py-2">
            <span id={`${heading}-${row.id}`} className="text-body text-(--office-ink)">
              {row.title}
            </span>
            <button
              type="button"
              className={BUTTON}
              aria-describedby={`${heading}-${row.id}`}
              onClick={() => onView(row.id)}
            >
              {PDF_SIGNATURES_COPY.viewVersion}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
