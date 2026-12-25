'use client';

// The most used documents on Home (docs/specs/013-workspace/explorer-designs.md "Columns"): one line of pictures over
// the recent list and its preview, as many as the width holds; on a phone it scrolls sideways.
import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { isGenerated } from '@/components/primitives/GeneratedPill';
import { useIsMobileViewport } from '@/hooks/ui/useIsMobileViewport';
import { useExplorer } from '../../ExplorerContext';
import { documentEntryPropsFor, type DocumentEntryProps } from '../../explorer-view-props';
import type { PaneModel } from '../../usePaneModel';
import type { PaneDocument } from '../../views';
import { useDesignData } from '../kit/DesignData';
import { DocumentName, DocumentPicture, useDesignEntry } from '../kit/entry';
import { GeneratedMark } from '../kit/Marks';
import { openPeek } from '../kit/peek-store';
import { GAP_PX, mostUsedOf, picturesAcross, PHONE_PICTURES } from './most-used';

/** The menu at the left and the line's own margins (w-56, mx-4). */
const BESIDE_LINE_PX = 256;
const PICTURE = 'block aspect-[16/10] w-full overflow-hidden rounded-control border';

export function MostUsedLine({
  documents,
  pane,
}: {
  /** The list under the line, in the origin chosen there. */
  documents: readonly PaneDocument[];
  pane: PaneModel;
}) {
  const { loading: listing } = useExplorer();
  const { status, withinReach } = useDesignData();
  const phone = useIsMobileViewport();
  const line = useRef<HTMLUListElement>(null);
  // What the line will hold, before it is measured: its room is kept from the first paint, so the list never moves.
  const [across, setAcross] = useState(() => picturesAcross(window.innerWidth - BESIDE_LINE_PX));
  const loading = listing || status === 'loading';
  useLayoutEffect(() => {
    const el = line.current;
    if (!el) return;
    // Told once at the start too, before the first paint.
    const resized = new ResizeObserver(() => setAcross(picturesAcross(el.clientWidth)));
    resized.observe(el);
    return () => resized.disconnect();
  }, []);
  const count = phone ? PHONE_PICTURES : across;
  const shown = useMemo(
    () => mostUsedOf(documents, withinReach, count),
    [documents, withinReach, count],
  );
  const none = !loading && count > 0 && shown.length === 0;
  return (
    <section
      aria-label="Most Used"
      className={`shrink-0 border-b border-slate-200 dark:border-slate-700 ${none ? 'hidden' : ''}`}
    >
      <h2 className="flex h-field items-center px-4 text-supporting text-slate-600 dark:text-slate-400">
        Most Used
      </h2>
      <ul
        ref={line}
        className="mx-4 flex max-md:-mx-0 max-md:snap-x max-md:scroll-px-4 max-md:overflow-x-auto max-md:px-4"
        style={{ gap: GAP_PX }}
      >
        {loading
          ? Array.from({ length: count }, (_, i) => (
              <li key={i} aria-hidden className={TILE}>
                <span
                  className={`${PICTURE} border-transparent bg-slate-200 motion-safe:animate-pulse dark:bg-slate-800`}
                />
                <span className="block h-row" />
              </li>
            ))
          : shown.map((document) => (
              <Tile
                key={document.id}
                entry={documentEntryPropsFor(pane.documentViewProps, document)}
              />
            ))}
        {/* Fewer than fit keep their size: the rest of the line stays empty. */}
        {!phone && !loading
          ? Array.from({ length: Math.max(0, count - shown.length) }, (_, i) => (
              <li key={`rest-${i}`} aria-hidden className={TILE} />
            ))
          : null}
      </ul>
    </section>
  );
}

const TILE = 'group relative min-w-0 max-md:w-36 max-md:shrink-0 max-md:snap-start md:flex-1';

/** A picture and a name. The picture is the preview already, so a press opens the document. */
function Tile({ entry }: { entry: DocumentEntryProps }) {
  const { document: doc, ownerId } = entry;
  // Not in the selection: the same document stands in the list below, where it is selected.
  const { href, root, menu, menuButton } = useDesignEntry({ ...entry, selection: undefined });
  // No entry of the list: the arrows, Peek's steps and the selection belong to the rows below.
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== ' ' || !(e.target as Element).matches('a')) return;
    e.preventDefault();
    openPeek(doc.id);
  };
  return (
    <li onContextMenu={root.onContextMenu} onKeyDown={onKeyDown} className={TILE}>
      <DocumentName
        entry={entry}
        href={href}
        className="flex min-w-0 flex-col rounded-control text-body text-slate-900 outline-none dark:text-slate-50"
        nameClassName="h-row"
        before={
          <DocumentPicture
            document={doc}
            ownerId={ownerId}
            className={`${PICTURE} border-slate-200 bg-white transition-colors group-focus-within:outline-2 group-focus-within:outline-offset-1 group-focus-within:outline-brand-500 group-hover:border-brand-500 dark:border-slate-700 dark:bg-slate-950`}
          />
        }
        mark={isGenerated(doc) ? <GeneratedMark /> : null}
      />
      <span className="absolute right-1 top-1 rounded-control bg-white/90 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 has-aria-expanded:opacity-100 max-md:hidden dark:bg-slate-900/90">
        {menuButton}
      </span>
      {menu}
    </li>
  );
}
