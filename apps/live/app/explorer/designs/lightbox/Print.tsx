'use client';

// One picture on the wall: a press opens it; its name under it, or in the readout alone at the smallest size.
import { SelectionCheckbox } from '../../entry-selection';
import { isGenerated } from '@/components/primitives/GeneratedPill';
import type { DocumentEntryProps } from '../../explorer-view-props';
import { DocumentName, DocumentPicture, useDesignEntry } from '../kit/entry';
import { GeneratedMark, StarMark } from '../kit/Marks';
import { CAPTION_PX, EDGE_PX, type WallGrid } from './wall';

export type Edge = { label: string; date: string | null };

export function Print({
  entry,
  grid,
  edge,
}: {
  entry: DocumentEntryProps;
  grid: WallGrid;
  /** The day, week or month that starts at this picture. */
  edge: Edge | null;
}) {
  const { document: doc, ownerId, selected, selection } = entry;
  const { href, root, menu, menuButton } = useDesignEntry(entry);
  return (
    <li {...root} className="group relative min-w-0">
      <EdgeLine edge={edge} />
      <DocumentName
        entry={entry}
        href={href}
        className="lightbox-print-link flex min-w-0 flex-col rounded-control text-body text-slate-800 outline-none dark:text-slate-100 [&>span:last-child]:truncate"
        nameClassName={grid.captions ? 'flex items-center' : 'sr-only'}
        nameStyle={grid.captions ? { height: CAPTION_PX } : undefined}
        before={
          <DocumentPicture
            document={doc}
            ownerId={ownerId}
            className="block w-full overflow-hidden rounded-control border border-slate-300/70 bg-white shadow-sm transition-[border-color,box-shadow] group-focus-within:outline-2 group-focus-within:outline-offset-2 group-focus-within:outline-brand-500 group-hover:border-slate-400 group-hover:shadow-md dark:border-slate-700 dark:bg-slate-950 dark:group-hover:border-slate-500"
            style={{ height: grid.picture }}
          />
        }
        mark={
          grid.captions && (isGenerated(doc) || entry.favourite) ? (
            <>
              {isGenerated(doc) ? <GeneratedMark /> : null}
              {entry.favourite ? <StarMark /> : null}
            </>
          ) : null
        }
      />
      {selected ? <Ring height={grid.picture} /> : null}
      <SelectionCheckbox
        name={doc.name}
        selection={selection}
        className={`lightbox-check design-check ${selection?.anySelected ? '' : 'max-sm:hidden'} ${grid.captions ? '' : 'max-md:hidden'}`}
      />
      <span
        style={{ top: EDGE_PX + 4 }}
        className="absolute right-1 rounded-control bg-white/90 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 has-aria-expanded:opacity-100 pointer-coarse:opacity-100 dark:bg-slate-900/90"
      >
        {menuButton}
      </span>
      {menu}
    </li>
  );
}

/** What is written on the sheet's edge over a picture; the line is there whether or not anything is. */
export function EdgeLine({ edge }: { edge: Edge | null }) {
  return (
    <span
      className="flex items-center gap-1.5 whitespace-nowrap text-supporting text-slate-900 dark:text-slate-50"
      style={{ height: EDGE_PX }}
    >
      {edge?.label}
      {edge?.date ? (
        <span className="tabular-nums text-slate-600 dark:text-slate-400">{edge.date}</span>
      ) : null}
    </span>
  );
}

/** A grease pencil's ring round the picture, never quite closed on itself. */
function Ring({ height }: { height: number }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      className="lightbox-ring pointer-events-none absolute -left-2 -right-2 w-[calc(100%+1rem)]"
      style={{ top: EDGE_PX - 8, height: height + 16 }}
    >
      <path
        pathLength={1}
        d="M10 7C34 2 74 1 94 7C99 26 99 72 95 93C72 99 27 99 5 94C1 72 1 27 6 9C14 4 32 4 46 5"
      />
    </svg>
  );
}
