'use client';

// The person's own documents to choose one of (docs/specs/034-text-documents/files-and-print.md "Opening", objects.md
// "Inserting and editing"): newest first, one left out where asked, narrowed by a search on their names. Each is a link
// (File > Open: a press opens it here, a modified or middle press in a new browser tab) or a button handing it to the
// caller (Insert > Drawing). One tab stop in the list: Up and Down move through it, Home and End to its ends, Down from
// the search goes into it. Loading, none, no match and a failed list each say so.
import { useCallback, useRef, useState, type KeyboardEvent } from 'react';
import type { DocumentSummary } from '@livedoc/api-schema';
import { useOwnDocuments } from '@/components/dialogs/useOwnDocuments';
import { matchOpenTargets, openTargets, savedDay } from '@/lib/office/office-open';
import { OfficeDialogMessage, OfficeDialogSearch } from './OfficeDialogFields';

const KEY_STEPS: Record<string, (at: number, last: number) => number> = {
  ArrowDown: (at, last) => Math.min(at + 1, last),
  ArrowUp: (at) => Math.max(at - 1, 0),
  Home: () => 0,
  End: (_, last) => last,
};

/** What a press on a document does: open its link (and say so), or hand it to the caller. */
export type OfficeDocumentPress =
  | { kind: 'link'; onOpened: () => void }
  | { kind: 'pick'; onPick: (document: DocumentSummary) => void };

const ROW =
  'flex min-h-row w-full items-center justify-between gap-3 px-3 text-left text-body text-(--office-ink) outline-none hover:bg-(--office-hover) focus-visible:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus) focus-visible:ring-inset pointer-coarse:min-h-11';

export function OfficeDocumentList({
  ownerId,
  leaveOut,
  what,
  press,
}: {
  ownerId: string;
  // The document not listed (this one, for File > Open); null lists every one.
  leaveOut: string | null;
  // Names the list in the log of a failed list.
  what: string;
  press: OfficeDocumentPress;
}) {
  const pick = useCallback(
    (documents: readonly DocumentSummary[]) => openTargets(documents, leaveOut),
    [leaveOut],
  );
  const { listing, retry } = useOwnDocuments(ownerId, pick, what);
  const [query, setQuery] = useState('');
  const list = useRef<HTMLUListElement | null>(null);
  const shown = listing.state === 'ready' ? matchOpenTargets(listing.documents, query) : [];

  const links = () => [
    ...(list.current?.querySelectorAll<HTMLElement>('[data-document-row]') ?? []),
  ];
  const onListKey = (event: KeyboardEvent<HTMLUListElement>) => {
    const step = KEY_STEPS[event.key];
    if (!step) return;
    event.preventDefault();
    const items = links();
    items[step(items.indexOf(document.activeElement as HTMLElement), items.length - 1)]?.focus();
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div
        onKeyDown={(event) => {
          if (event.key !== 'ArrowDown') return;
          event.preventDefault();
          links()[0]?.focus();
        }}
      >
        <OfficeDialogSearch label="Search your documents" value={query} onChange={setQuery} />
      </div>
      {listing.state === 'loading' ? (
        <OfficeDialogMessage>
          <p role="status">Loading your documents…</p>
        </OfficeDialogMessage>
      ) : listing.state === 'failed' ? (
        <OfficeDialogMessage>
          <div role="alert" className="flex items-center gap-3">
            <span>Your documents could not be listed.</span>
            <button
              type="button"
              onClick={retry}
              className="touch-target relative rounded-full px-3 py-1 text-(--office-primary) outline-none hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus)"
            >
              Try again
            </button>
          </div>
        </OfficeDialogMessage>
      ) : shown.length === 0 ? (
        <OfficeDialogMessage>
          <p role="status">
            {listing.documents.length === 0
              ? 'You have no other documents yet'
              : 'No document is called that'}
          </p>
        </OfficeDialogMessage>
      ) : (
        <ul
          ref={list}
          aria-label="Your documents"
          onKeyDown={onListKey}
          className="max-h-80 overflow-y-auto rounded-control border border-(--office-line) py-1"
        >
          {shown.map((d, index) => (
            <li key={d.id}>
              {press.kind === 'link' ? (
                <a
                  href={`/document/${encodeURIComponent(d.id)}`}
                  data-document-row
                  tabIndex={index === 0 ? 0 : -1}
                  onClick={press.onOpened}
                  className={ROW}
                >
                  <DocumentRow document={d} />
                </a>
              ) : (
                <button
                  type="button"
                  data-document-row
                  tabIndex={index === 0 ? 0 : -1}
                  onClick={() => press.onPick(d)}
                  className={ROW}
                >
                  <DocumentRow document={d} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function DocumentRow({ document }: { document: DocumentSummary }) {
  return (
    <>
      <span className="truncate">{document.name}</span>
      <span className="shrink-0 text-supporting text-(--office-muted)">
        {savedDay(document.savedAt)}
      </span>
    </>
  );
}
