'use client';

// The active row, large (docs/specs/013-workspace/explorer-designs.md "Index"): on a wide screen, beside the table.
import { useDeferredValue } from 'react';
import Link from 'next/link';
import { hrefForDocument } from '../../document-row-shared';
import type { PaneModel } from '../../usePaneModel';
import { DocumentFacts } from '../kit/DocumentFacts';
import { DocumentPicture } from '../kit/entry';
import { DocumentMarks } from '../kit/Marks';
import type { IndexRows } from './useIndexRows';

/** The preview's most, w-96. */
const PICTURE_WIDE_PX = 384;

export function IndexPreview({ index, pane }: { index: IndexRows; pane: PaneModel }) {
  // A beat behind the row: moving fast through the table never waits for a picture.
  const row = useDeferredValue(index.active);
  if (!row) return null;
  const doc = row.document;
  return (
    <aside aria-label="Preview" className="hidden w-80 shrink-0 xl:block 2xl:w-96">
      <div
        key={doc.id}
        className="sticky top-14 max-h-[calc(100dvh-3.5rem)] overflow-y-auto pb-8 pt-6"
      >
        <Link href={hrefForDocument(doc)} aria-hidden="true" tabIndex={-1}>
          <DocumentPicture
            document={doc}
            ownerId={pane.documentViewProps.ownerId}
            wide={PICTURE_WIDE_PX}
            className="flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-control border border-slate-200 bg-white p-2 hover:border-slate-400 dark:border-slate-700 dark:bg-slate-950 dark:hover:border-slate-500"
          />
        </Link>
        <h2 className="mb-3 mt-3 flex flex-wrap items-center gap-x-2 text-panel-title">
          {doc.name}
          <DocumentMarks
            document={doc}
            favourite={pane.documentViewProps.favouriteIds.has(doc.id)}
            words
          />
        </h2>
        <DocumentFacts document={doc} />
        <p className="mt-6 text-supporting text-slate-600 dark:text-slate-300">
          Enter opens it, Shift Enter peeks.
        </p>
      </div>
    </aside>
  );
}
