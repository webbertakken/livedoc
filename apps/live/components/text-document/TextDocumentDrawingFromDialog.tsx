'use client';

// Insert > Drawing > From a LiveDoc document (docs/specs/034-text-documents/objects.md "Inserting and editing"): the
// person's documents (OfficeDocumentList, this one included), then a document's canvas tabs, with Back; a tab pressed
// is read and its elements handed over, to be copied, unlinked, into a new drawing tab. A document with no canvas, and a
// list or a tab that cannot be read, each say so; a failed read has Try again.
import { useCallback, useEffect, useState } from 'react';
import type { DocumentSummary, TabSummary } from '@livedoc/api-schema';
import type { Element } from '@livedoc/document';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import { OfficeDialogMessage } from '@/components/office/OfficeDialogFields';
import { OfficeDocumentList } from '@/components/office/OfficeDocumentList';
import { apiLoadDocument } from '@/lib/api/documents';
import { apiLoadTab } from '@/lib/api/tabs';
import { debugLog } from '@/lib/debug-log';
import { drawingSources } from '@/lib/text-document/text-document-drawing-sources';

type Tabs =
  { state: 'loading' } | { state: 'failed' } | { state: 'ready'; tabs: readonly TabSummary[] };
type Taking = { state: 'idle' } | { state: 'taking' } | { state: 'failed'; tab: TabSummary };

const ACTION =
  'touch-target relative rounded-full px-3 py-1 text-body text-(--office-primary) outline-none hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus)';
const ROW =
  'flex min-h-row w-full items-center px-3 text-left text-body text-(--office-ink) outline-none hover:bg-(--office-hover) focus-visible:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus) focus-visible:ring-inset disabled:opacity-40 pointer-coarse:min-h-11';

export function TextDocumentDrawingFromDialog({
  ownerId,
  onTake,
  onClose,
}: {
  ownerId: string;
  // A canvas's elements, as stored, to copy into a new drawing tab.
  onTake: (elements: readonly Element[]) => void;
  onClose: () => void;
}) {
  const [chosen, setChosen] = useState<DocumentSummary | null>(null);
  return (
    <OfficeDialog open onClose={onClose} title="Insert a drawing" wide>
      {chosen ? (
        <DrawingTabs
          ownerId={ownerId}
          document={chosen}
          onBack={() => setChosen(null)}
          onTake={onTake}
        />
      ) : (
        <OfficeDocumentList
          ownerId={ownerId}
          leaveOut={null}
          what="text-document drawing from"
          press={{ kind: 'pick', onPick: setChosen }}
        />
      )}
    </OfficeDialog>
  );
}

function DrawingTabs({
  ownerId,
  document,
  onBack,
  onTake,
}: {
  ownerId: string;
  document: DocumentSummary;
  onBack: () => void;
  onTake: (elements: readonly Element[]) => void;
}) {
  const [tabs, setTabs] = useState<Tabs>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [taking, setTaking] = useState<Taking>({ state: 'idle' });

  useEffect(() => {
    let live = true;
    apiLoadDocument(ownerId, document.id).then(
      (loaded) => {
        if (!live) return;
        if (!loaded) debugLog('[text-document] drawing source gone', { documentId: document.id });
        setTabs(
          loaded ? { state: 'ready', tabs: drawingSources(loaded.tabs) } : { state: 'failed' },
        );
      },
      (error: unknown) => {
        debugLog('[text-document] drawing source not read', { error: String(error) });
        if (live) setTabs({ state: 'failed' });
      },
    );
    return () => {
      live = false;
    };
  }, [ownerId, document.id, attempt]);

  const take = useCallback(
    async (tab: TabSummary) => {
      setTaking({ state: 'taking' });
      const loaded = await apiLoadTab(ownerId, document.id, tab.id, null).catch(
        (error: unknown) => {
          debugLog('[text-document] drawing tab not read', { error: String(error) });
          return null;
        },
      );
      if (!loaded) {
        setTaking({ state: 'failed', tab });
        return;
      }
      debugLog('[text-document] drawing taken', { count: loaded.elements.length });
      onTake(loaded.elements);
    },
    [ownerId, document.id, onTake],
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex items-center gap-2">
        <button type="button" onClick={onBack} className={ACTION}>
          Back
        </button>
        <h3 className="truncate text-body font-medium text-(--office-ink)">{document.name}</h3>
      </div>
      {tabs.state === 'loading' ? (
        <OfficeDialogMessage>
          <p role="status">Loading its tabs…</p>
        </OfficeDialogMessage>
      ) : tabs.state === 'failed' ? (
        <OfficeDialogMessage>
          <div role="alert" className="flex items-center gap-3">
            <span>This document could not be read.</span>
            <button
              type="button"
              onClick={() => {
                setTabs({ state: 'loading' });
                setAttempt((n) => n + 1);
              }}
              className={ACTION}
            >
              Try again
            </button>
          </div>
        </OfficeDialogMessage>
      ) : tabs.tabs.length === 0 ? (
        <OfficeDialogMessage>
          <p role="status">No drawing to take from this document</p>
        </OfficeDialogMessage>
      ) : (
        <ul
          aria-label={`Drawings in ${document.name}`}
          className="max-h-80 overflow-y-auto rounded-control border border-(--office-line) py-1"
        >
          {tabs.tabs.map((tab) => (
            <li key={tab.id}>
              <button
                type="button"
                disabled={taking.state === 'taking'}
                onClick={() => void take(tab)}
                className={ROW}
              >
                <span className="truncate">{tab.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {taking.state === 'taking' ? (
        <p role="status" className="text-body text-(--office-muted)">
          Taking the drawing…
        </p>
      ) : taking.state === 'failed' ? (
        <div role="alert" className="flex items-center gap-3 text-body text-(--office-ink)">
          <span>{taking.tab.name} could not be read.</span>
          <button type="button" onClick={() => void take(taking.tab)} className={ACTION}>
            Try again
          </button>
        </div>
      ) : null}
    </div>
  );
}
