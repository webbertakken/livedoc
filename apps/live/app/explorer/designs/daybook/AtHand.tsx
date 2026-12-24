'use client';

// At Hand (docs/specs/013-workspace/explorer-designs.md "One list, not three"): the documents used most, as pictures.
import { documentEntryPropsFor } from '../../explorer-view-props';
import type { DocumentEntryProps } from '../../explorer-view-props';
import type { PaneModel } from '../../usePaneModel';
import { isGenerated } from '@/components/primitives/GeneratedPill';
import { DocumentName, DocumentPicture, useDesignEntry } from '../kit/entry';
import { GeneratedMark } from '../kit/Marks';
import { useAtHand } from '../kit/useAtHand';
import { MarginSection } from './DaybookStream';

const AT_HAND = 6;
const GRID = 'grid grid-cols-3 gap-x-4 gap-y-3 lg:grid-cols-6';
const PICTURE =
  'block h-[4.75rem] w-full overflow-hidden rounded-control border bg-white dark:bg-slate-950';

export function AtHand({ pane }: { pane: PaneModel }) {
  const documents = useAtHand(AT_HAND);
  if (documents?.length === 0) return null;
  return (
    <MarginSection label="At Hand">
      <ul className={GRID}>
        {documents
          ? documents.map((doc) => (
              <AtHandTile key={doc.id} entry={documentEntryPropsFor(pane.documentViewProps, doc)} />
            ))
          : Array.from({ length: AT_HAND }, (_, i) => (
              <li key={i} aria-hidden>
                <span
                  className={`${PICTURE} border-transparent bg-slate-200/70! motion-safe:animate-pulse dark:bg-slate-800!`}
                />
                <span className="mt-1.5 block h-icon-title" />
              </li>
            ))}
      </ul>
    </MarginSection>
  );
}

function AtHandTile({ entry }: { entry: DocumentEntryProps }) {
  const { document: doc, ownerId } = entry;
  // Not in the selection: the same document stands in the stream below, where it is selected.
  const { href, menu, menuButton, root } = useDesignEntry({ ...entry, selection: undefined });
  const { onContextMenu } = root;
  return (
    <li className="group relative min-w-0" onContextMenu={onContextMenu}>
      <DocumentName
        entry={entry}
        href={href}
        className="flex min-w-0 flex-col gap-2 rounded-control text-body text-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 dark:text-slate-100"
        before={
          <DocumentPicture
            document={doc}
            ownerId={ownerId}
            className={`${PICTURE} border-slate-200 transition-colors group-hover:border-slate-400 dark:border-slate-700 dark:group-hover:border-slate-500`}
          />
        }
        mark={isGenerated(doc) ? <GeneratedMark /> : null}
      />
      <span className="absolute right-1 top-1 rounded-control bg-white/90 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 has-aria-expanded:opacity-100 pointer-coarse:hidden dark:bg-slate-900/90">
        {menuButton}
      </span>
      {menu}
    </li>
  );
}
