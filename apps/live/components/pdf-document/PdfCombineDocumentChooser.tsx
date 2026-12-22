'use client';

// Add a LiveDoc document… in Combine files (docs/specs/035-pdf-documents/organising-pages.md "Combining files"): the
// person's own documents, this one left out, with Back to the files; a press on one reads its tabs that may be
// combined: one joins at once, several are listed with Back to the documents, none is said, a text
// document pointed to the PDF copy kept of it first. A document that cannot be read says so, with Try again.
import { useCallback, useEffect, useState } from 'react';
import type { DocumentSummary, TabSummary } from '@livedoc/api-schema';
import { OfficeDialogMessage } from '@/components/office/OfficeDialogFields';
import { OfficeDocumentList } from '@/components/office/OfficeDocumentList';
import { PdfCombineFilesCopy } from '@/lib/pdf-document/pdf-combine-files';
import type { PdfCombineFiles } from '@/lib/pdf-document/usePdfCombineFiles';

type Tabs =
  | { readonly state: 'reading' }
  | { readonly state: 'unread' }
  | { readonly state: 'read'; readonly tabs: readonly TabSummary[] };

const ACTION =
  'touch-target relative rounded-full px-3 py-1 text-body text-(--office-primary) outline-none hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus)';
const ROW =
  'flex min-h-row w-full items-center px-3 text-left text-body text-(--office-ink) outline-none hover:bg-(--office-hover) focus-visible:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus) focus-visible:ring-inset pointer-coarse:min-h-11';

export function PdfCombineDocumentChooser({
  combines,
  onBack,
  onJoined,
  nothing = PdfCombineFilesCopy.nothingToCombine,
}: {
  combines: Pick<PdfCombineFiles, 'place' | 'documentTabs' | 'addDocument'>;
  /** What a document with no tab to add says. */
  nothing?: string;
  /** Back to the files, nothing added. */
  onBack: () => void;
  /** A tab was chosen: the files show again while it is written. */
  onJoined: () => void;
}) {
  const [chosen, setChosen] = useState<DocumentSummary | null>(null);
  const { addDocument } = combines;
  const join = useCallback(
    (document: DocumentSummary, tab: TabSummary, several: boolean) => {
      onJoined();
      void addDocument(document, tab, several);
    },
    [addDocument, onJoined],
  );
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3" data-pdf-combine-chooser="">
      {chosen ? (
        <DocumentTabs
          document={chosen}
          read={combines.documentTabs}
          nothing={nothing}
          onBack={() => setChosen(null)}
          onJoin={join}
        />
      ) : (
        <>
          <div>
            <button type="button" onClick={onBack} className={ACTION}>
              {PdfCombineFilesCopy.back}
            </button>
          </div>
          <OfficeDocumentList
            ownerId={combines.place.ownerId}
            leaveOut={combines.place.documentId}
            what="pdf combine documents"
            press={{ kind: 'pick', onPick: setChosen }}
          />
        </>
      )}
    </div>
  );
}

function DocumentTabs({
  document,
  read,
  nothing,
  onBack,
  onJoin,
}: {
  document: DocumentSummary;
  read: PdfCombineFiles['documentTabs'];
  onBack: () => void;
  onJoin: (document: DocumentSummary, tab: TabSummary, several: boolean) => void;
  nothing: string;
}) {
  const [tabs, setTabs] = useState<Tabs>({ state: 'reading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    void read(document.id).then((found) => {
      if (!live) return;
      if (found === null) return setTabs({ state: 'unread' });
      // One that may be combined joins at once.
      if (found.length === 1) return onJoin(document, found[0]!, false);
      setTabs({ state: 'read', tabs: found });
    });
    return () => {
      live = false;
    };
  }, [read, document, attempt, onJoin]);

  return (
    <>
      <div className="flex items-center gap-2">
        <button type="button" onClick={onBack} className={ACTION}>
          {PdfCombineFilesCopy.back}
        </button>
        <h3 className="truncate text-body font-medium text-(--office-ink)">{document.name}</h3>
      </div>
      {tabs.state === 'reading' ? (
        <OfficeDialogMessage>
          <p role="status">{PdfCombineFilesCopy.loadingTabs}</p>
        </OfficeDialogMessage>
      ) : tabs.state === 'unread' ? (
        <OfficeDialogMessage>
          <div role="alert" className="flex items-center gap-3">
            <span>{PdfCombineFilesCopy.documentUnread}</span>
            <button
              type="button"
              onClick={() => {
                setTabs({ state: 'reading' });
                setAttempt((n) => n + 1);
              }}
              className={ACTION}
            >
              {PdfCombineFilesCopy.tryAgain}
            </button>
          </div>
        </OfficeDialogMessage>
      ) : tabs.tabs.length === 0 ? (
        <OfficeDialogMessage>
          <p role="status">{document.textDocument ? PdfCombineFilesCopy.textDocument : nothing}</p>
        </OfficeDialogMessage>
      ) : (
        <ul
          aria-label={PdfCombineFilesCopy.documentTabs(document.name)}
          className="max-h-80 overflow-y-auto rounded-control border border-(--office-line) py-1"
        >
          {tabs.tabs.map((tab) => (
            <li key={tab.id}>
              <button type="button" onClick={() => onJoin(document, tab, true)} className={ROW}>
                <span className="truncate">{tab.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
