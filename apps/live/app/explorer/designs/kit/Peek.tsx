'use client';

// Peek (docs/specs/013-workspace/explorer-designs.md "Peek"): a large picture of a document and its facts over the
// list, the arrows moving to the next one the list shows.
import { BAR_BUTTON } from '@/components/chrome/bar-button';
import { useCallback, useEffect, useId } from 'react';
import { Button, ChevronLeftIcon, ChevronRightIcon, CloseIcon, Dialog, Tooltip } from '@livedoc/ui';
import { useLatest } from '@/hooks/ui/useLatest';
import { useRelativeNow } from '@/lib/relative-time';
import { assignAppLocation } from '@/lib/app-location';
import { hrefForDocument } from '../../document-row-shared';
import { entryToward } from '../../entry-selection';
import { useExplorer } from '../../ExplorerContext';
import { useExplorerDocumentsById } from '../../useDocumentEntryFor';
import { ENTRY_ATTRIBUTE } from '../../useExplorerSelection';
import type { PaneDocument } from '../../views';
import { useDesignData } from './DesignData';
import { DocumentPicture } from './entry';
import { entryOf, focusEntry } from './entry-focus';
import { DocumentMarks } from './Marks';
import { closePeek, openPeek, usePeeked } from './peek-store';
import { usePlaceOf } from './places';
import { changedLine } from './facts';

/** The dialog's most, its 3xl. */
const PICTURE_WIDE_PX = 768;

const STEP: Readonly<Record<string, string>> = {
  ArrowRight: 'ArrowRight',
  ArrowLeft: 'ArrowLeft',
  ArrowDown: 'ArrowDown',
  ArrowUp: 'ArrowUp',
};

export function Peek() {
  const id = usePeeked();
  const documentsById = useExplorerDocumentsById();
  const doc = id === null ? undefined : documentsById.get(id);
  return doc ? <PeekDialog document={doc} /> : null;
}

function PeekDialog({ document: doc }: { document: PaneDocument }) {
  const { ownerId, favouriteIds } = useExplorer();
  const titleId = useId();
  const now = useRelativeNow();
  const place = usePlaceOf()(doc);
  const { activityOf } = useDesignData();
  const close = useCallback(() => {
    closePeek();
    // Once the dialog has let go of the focus: the document it closed on, which the arrows may have moved to.
    requestAnimationFrame(() => focusEntry(doc.id));
  }, [doc.id]);
  const step = (key: string) => {
    const from = entryOf(doc.id);
    const next = from && entryToward(from, key);
    const nextId = next?.getAttribute(ENTRY_ATTRIBUTE);
    if (!next || !nextId) return;
    next.scrollIntoView({ block: 'nearest' });
    openPeek(nextId);
  };
  const onKey = (e: KeyboardEvent) => {
    const onControl = (e.target as Element).closest('button, a') !== null;
    if (e.key === ' ' && !onControl) {
      e.preventDefault();
      close();
    } else if (STEP[e.key]) {
      e.preventDefault();
      step(STEP[e.key]!);
    } else if (e.key === 'Enter' && !onControl) {
      assignAppLocation(hrefForDocument(doc));
    }
  };
  // Wherever the focus is: the dialog's own panel holds it as it opens.
  const latest = useLatest(onKey);
  useEffect(() => {
    const listen = (e: KeyboardEvent) => latest.current(e);
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, [latest]);
  return (
    <Dialog
      open
      onClose={close}
      titleId={titleId}
      initialFocus="container"
      size="3xl"
      backdrop="desktop-light"
      className="design-peek flex flex-col overflow-hidden p-0!"
    >
      <div className="flex min-h-0 flex-1 flex-col">
        <DocumentPicture
          key={doc.id}
          document={doc}
          ownerId={ownerId}
          wide={PICTURE_WIDE_PX}
          className="design-peek-picture flex h-[min(62vh,40rem)] w-full items-center justify-center bg-white p-4 dark:bg-slate-950"
        />
        <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 px-4 py-3 dark:border-slate-700">
          <div className="min-w-0 flex-1">
            <h2
              id={titleId}
              className="flex min-w-0 items-center gap-2 text-panel-title text-slate-900 dark:text-slate-50"
            >
              <span className="truncate">{doc.name}</span>
              <DocumentMarks document={doc} favourite={favouriteIds.has(doc.id)} words />
            </h2>
            <p className="truncate text-supporting text-slate-600 dark:text-slate-300">
              {place.label} · {changedLine(doc, activityOf(doc.id), now)}
            </p>
          </div>
          <Tooltip label="Previous">
            <button
              type="button"
              aria-label="Previous"
              onClick={() => step('ArrowLeft')}
              className={BAR_BUTTON}
            >
              <ChevronLeftIcon size={16} />
            </button>
          </Tooltip>
          <Tooltip label="Next">
            <button
              type="button"
              aria-label="Next"
              onClick={() => step('ArrowRight')}
              className={BAR_BUTTON}
            >
              <ChevronRightIcon size={16} />
            </button>
          </Tooltip>
          <Button size="sm" onClick={() => assignAppLocation(hrefForDocument(doc))}>
            Open
          </Button>
          <Tooltip label="Close">
            <button type="button" aria-label="Close" onClick={close} className={BAR_BUTTON}>
              <CloseIcon size={14} />
            </button>
          </Tooltip>
        </div>
      </div>
    </Dialog>
  );
}
