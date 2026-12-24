'use client';

// Home in Columns (docs/specs/013-workspace/explorer-designs.md "Columns"): the quick view. What was touched last beside
// what is used most, as pictures, enough of each to find most days' work without a search.
import type { ReactNode } from 'react';
import { useRelativeNow } from '@/lib/relative-time';
import { isGenerated } from '@/components/primitives/GeneratedPill';
import { documentEntryPropsFor, type DocumentEntryProps } from '../../explorer-view-props';
import { useExplorer } from '../../ExplorerContext';
import type { PaneModel } from '../../usePaneModel';
import type { PaneDocument } from '../../views';
import { useDesignData } from '../kit/DesignData';
import { DocumentName, DocumentPicture, useDesignEntry } from '../kit/entry';
import { GeneratedMark, StarMark } from '../kit/Marks';
import { OriginSwitch } from '../kit/OriginSwitch';
import { touchedLabel } from '../kit/time-groups';
import type { DesignList } from '../kit/useDesignList';
import { ORIGIN_LOOK } from './ListColumn';
import { useQuickView } from './quick-view';

const RECENT = 15;
const MOST_USED = 15;
const GRID = 'grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-3 2xl:grid-cols-4';

export function Home({
  list,
  pane,
  state,
}: {
  list: DesignList;
  pane: PaneModel;
  state: ReactNode | null;
}) {
  const { go } = useExplorer();
  const now = useRelativeNow();
  const { recent, mostUsed, loading } = useQuickView(list, RECENT, MOST_USED);
  return (
    <div className="columns-column flex min-w-0 flex-1 flex-col">
      <div className="flex min-h-12 shrink-0 flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2">
        <h1 className="text-panel-title">Home</h1>
        <OriginSwitch origin={list.origin} counts={list.counts} look={ORIGIN_LOOK} />
      </div>
      {state ? (
        <div className="min-h-0 flex-1 overflow-y-auto p-4">{state}</div>
      ) : (
        <div className="flex min-h-0 flex-1 max-lg:flex-col max-lg:overflow-y-auto">
          <Half
            title="Recent"
            action={
              <button
                type="button"
                onClick={() => go({ kind: 'recent' })}
                className="rounded-control text-supporting text-brand-700 underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-brand-500 dark:text-brand-300"
              >
                See All
              </button>
            }
          >
            {loading ? (
              <TileSkeletons count={RECENT} />
            ) : (
              recent.map(({ document, at }) => (
                <QuickTile
                  key={document.id}
                  entry={documentEntryPropsFor(pane.documentViewProps, document)}
                  when={touchedLabel(at, now)}
                />
              ))
            )}
          </Half>
          <Half title="Most Used">
            {loading ? (
              <TileSkeletons count={MOST_USED} />
            ) : (
              mostUsed.map((document) => (
                <QuickTile
                  key={document.id}
                  entry={documentEntryPropsFor(pane.documentViewProps, document)}
                />
              ))
            )}
          </Half>
        </div>
      )}
    </div>
  );
}

function Half({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className="flex min-w-0 flex-col border-slate-200 lg:flex-1 lg:border-t lg:first:border-r dark:border-slate-700"
    >
      <h2 className="flex h-prominent shrink-0 items-center justify-between px-4 text-supporting text-slate-600 dark:text-slate-400">
        {title}
        {action}
      </h2>
      <div className="min-h-0 flex-1 px-4 pb-6 lg:overflow-y-auto">
        <ul className={GRID}>{children}</ul>
      </div>
    </section>
  );
}

/** A picture and a name. The picture is the preview, so a press opens the document. */
export function QuickTile({ entry, when }: { entry: DocumentEntryProps; when?: string }) {
  const { document: doc, ownerId } = entry;
  const { href, root, menu, menuButton } = useDesignEntry({ ...entry, selection: undefined });
  const others = useDesignData().activityOf(doc.id);
  const who = others?.people[0]?.name?.split(' ')[0];
  return (
    <li {...root} className="group relative min-w-0">
      <DocumentName
        entry={entry}
        href={href}
        className="flex min-w-0 flex-col rounded-control text-body text-slate-900 outline-none dark:text-slate-50"
        nameClassName="h-row"
        before={
          <DocumentPicture
            document={doc}
            ownerId={ownerId}
            className="block aspect-[16/10] w-full overflow-hidden rounded-control border border-slate-200 bg-white transition-colors group-hover:border-brand-500 group-focus-within:outline-2 group-focus-within:outline-offset-1 group-focus-within:outline-brand-500 dark:bg-slate-950 dark:border-slate-700"
          />
        }
        mark={
          <>
            {isGenerated(doc) ? <GeneratedMark /> : null}
            {entry.favourite ? <StarMark /> : null}
            {when ? (
              <span
                className={`ml-auto shrink-0 text-supporting tabular-nums ${others?.isNew ? 'text-brand-700 dark:text-brand-300' : 'text-slate-600 dark:text-slate-400'}`}
              >
                {who ? `${who} ` : ''}
                {when}
              </span>
            ) : null}
          </>
        }
      />
      <span className="absolute right-1 top-1 rounded-control bg-white/90 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 has-aria-expanded:opacity-100 max-sm:hidden dark:bg-slate-900/90">
        {menuButton}
      </span>
      {menu}
    </li>
  );
}

export function TileSkeletons({ count }: { count: number }) {
  return Array.from({ length: count }, (_, i) => (
    <li key={i} aria-hidden>
      <span className="block aspect-[16/10] w-full rounded-control bg-slate-200 motion-safe:animate-pulse dark:bg-slate-800" />
      <span className="block h-row" />
    </li>
  ));
}

/** The most used as one line of pictures over the list, or a grid beside it. */
export function MostUsed({
  documents,
  pane,
  look,
}: {
  documents: PaneDocument[];
  pane: PaneModel;
  look: 'line' | 'grid';
}) {
  if (documents.length === 0) return null;
  return (
    <section
      aria-label="Most Used"
      className={
        look === 'line'
          ? 'shrink-0 border-b border-slate-200 px-4 pb-1 dark:border-slate-700'
          : 'px-6 py-4'
      }
    >
      <h2
        className={
          look === 'line'
            ? 'flex h-field items-center text-supporting text-slate-600 dark:text-slate-400'
            : 'mb-3 text-panel-title'
        }
      >
        Most Used
      </h2>
      <ul
        className={
          look === 'line'
            ? 'grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] grid-rows-1 gap-x-3 [&>li:nth-child(n+10)]:hidden'
            : GRID
        }
      >
        {documents.map((document) => (
          <QuickTile
            key={document.id}
            entry={documentEntryPropsFor(pane.documentViewProps, document)}
          />
        ))}
      </ul>
    </section>
  );
}
