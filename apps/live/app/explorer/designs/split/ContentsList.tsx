'use client';

// Split's one list (docs/specs/013-workspace/explorer-designs.md "Split"): the path to the place at its head, then what
// the place holds. A folder opened takes the list's place; the keyboard's focus goes with it, and back.
import { useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import { ChevronRightIcon } from '@livedoc/ui';
import { useRelativeNow } from '@/lib/relative-time';
import { useExplorer } from '../../ExplorerContext';
import { documentEntryPropsFor } from '../../explorer-view-props';
import { useExplorerDropTarget } from '../../useExplorerDropTarget';
import type { PaneModel } from '../../usePaneModel';
import { ViewInfo } from '../../ViewInfo';
import { FilterChips, FilterToggle, useFilters } from '../kit/Filters';
import { blocksOf, inFirstScreen, LazyBlock, startsOf } from '../kit/LazyGroups';
import { OriginSwitch } from '../kit/OriginSwitch';
import { usePlaceOf } from '../kit/places';
import { TeamPageLink } from '../kit/TeamPageLink';
import { rem } from '../kit/text-size';
import { groupByTime, type TimeGroup } from '../kit/time-groups';
import type { DesignList } from '../kit/useDesignList';
import { useGlide } from '../kit/useGlide';
import { usePlaceCrumbs } from '../kit/usePlaceCrumbs';
import { useScrollPlaces } from '../kit/useScrollPlaces';
import { useActiveDocument } from './active';
import { DocumentRow, PLACED_ROW_PX, useFolderRowPx } from './DocumentRow';
import { FolderRow } from './FolderRow';
import { focusRow, listKeys, ROW } from './list-keys';

const ORIGIN_LOOK = {
  host: 'gap-0.5',
  choice: 'h-chip rounded-control px-2',
  chosen: 'text-brand-800 dark:text-brand-50',
  mark: 'rounded-control bg-brand-100 dark:bg-brand-500/30',
  count: 'text-supporting text-slate-600 dark:text-slate-300',
} as const;

type Group = {
  key: string;
  kind: TimeGroup['kind'] | null;
  /** None for a folder's own documents, which need no heading. */
  label: string | null;
  date: string | null;
  items: DesignList['documents'];
};

/** Where the focus lands once the place has changed: its first row, or the folder that was left. */
type Landing = 'first' | { folder: string } | null;

export function ContentsList({
  list,
  pane,
  placeKey,
  /** The place is a folder or the root of a space: it lists what is in it, not documents of many places. */
  isSpace,
  state,
}: {
  list: DesignList;
  pane: PaneModel;
  placeKey: string;
  isSpace: boolean;
  state: ReactNode | null;
}) {
  const { selected, loading, lensResult } = useExplorer();
  const now = useRelativeNow();
  const placeOf = usePlaceOf();
  const filters = useFilters();
  const { title, crumbs } = usePlaceCrumbs(list);
  const folderRowPx = useFolderRowPx();
  const rowPx = isSpace ? folderRowPx : PLACED_ROW_PX;
  const scroller = useRef<HTMLDivElement>(null);
  const active = useActiveDocument();
  // Another origin is another list: it starts at its top.
  const listKey = `${placeKey}:${list.origin}`;
  useScrollPlaces(listKey, !loading, scroller);
  const glide = useGlide(
    scroller,
    '[data-current="true"]',
    `${active} ${listKey} ${list.folders.length} ${list.documents.length}`,
  );

  const teamId = selected.kind === 'team' ? selected.id : null;
  const folderId = selected.kind === 'folder' ? selected.id : list.teamFolderId;
  const landing = useRef<Landing>(null);
  useLayoutEffect(() => {
    const to = landing.current;
    landing.current = null;
    if (!to || !scroller.current) return;
    const left =
      to === 'first'
        ? null
        : scroller.current.querySelector(`[data-folder="${CSS.escape(to.folder)}"]`);
    focusRow(left ?? scroller.current.querySelector(ROW));
  }, [placeKey]);
  const goUp = () => {
    const above = crumbs.at(-1);
    if (above) {
      landing.current = folderId ? { folder: folderId } : 'first';
      above.open();
    } else
      document
        .querySelector<HTMLElement>('[data-places] [role="treeitem"][aria-selected="true"]')
        ?.focus();
  };

  const drop = useExplorerDropTarget({ teamId, folderId });
  // Nothing in the place at all: no list to name, to split or to filter.
  const bare = state !== null && list.bare;
  const ranked = list.narrowed && lensResult.text.length > 0;
  const groups = useMemo<Group[]>(() => {
    if (isSpace)
      return [{ key: 'here', kind: null, label: null, date: null, items: list.documents }];
    return ranked
      ? [{ key: 'best', kind: null, label: 'Best matches', date: null, items: list.documents }]
      : groupByTime(list.documents, now);
  }, [isSpace, ranked, list.documents, now]);
  const starts = useMemo(() => startsOf(groups), [groups]);
  return (
    <section
      data-list=""
      aria-label={title}
      {...(isSpace ? drop.handlers : {})}
      onKeyDown={(e) => listKeys(e, goUp)}
      className={`flex min-h-0 min-w-0 flex-1 flex-col border-slate-200 dark:border-slate-700 ${
        state ? '' : 'lg:w-[26rem] lg:flex-none xl:w-[30rem] lg:border-r'
      } ${isSpace && drop.isDragOver ? 'bg-brand-50 dark:bg-brand-500/10' : ''}`}
    >
      <div className="flex h-12 shrink-0 items-center gap-1 pl-4 pr-2">
        {crumbs.length > 0 ? (
          <nav aria-label="Path" className="flex min-w-0 shrink-[3] items-center">
            {crumbs.map((crumb, i) => (
              <span key={`${i}:${crumb.name}`} className="flex min-w-8 items-center">
                <button
                  type="button"
                  onClick={i === crumbs.length - 1 ? goUp : crumb.open}
                  className="min-w-0 truncate rounded-control text-panel-title font-normal text-slate-600 underline-offset-4 hover:text-slate-900 hover:underline focus-visible:outline-2 focus-visible:outline-brand-500 pointer-coarse:min-h-11 dark:text-slate-400 dark:hover:text-slate-50"
                >
                  {crumb.name}
                </button>
                <span aria-hidden className="mx-1 shrink-0 text-slate-500 dark:text-slate-400">
                  <ChevronRightIcon size={12} />
                </span>
              </span>
            ))}
          </nav>
        ) : null}
        <h1 className="min-w-16 truncate text-panel-title">
          {selected.kind === 'home' ? (bare ? 'Home' : 'Recent') : title}
        </h1>
        <span className="ml-auto flex shrink-0 items-center gap-1">
          {folderId === null ? <TeamPageLink /> : null}
          {bare ? null : <FilterToggle open={filters.open} onToggle={filters.toggle} />}
        </span>
      </div>
      {bare ? null : (
        <div className="shrink-0 overflow-x-auto px-3 pb-2">
          <OriginSwitch origin={list.origin} counts={list.counts} look={ORIGIN_LOOK} />
        </div>
      )}
      {filters.open ? (
        <div className="shrink-0 px-3">
          <FilterChips open wrap />
        </div>
      ) : null}
      {bare || selected.kind !== 'offline' ? null : (
        <div className="shrink-0 px-3">
          <ViewInfo selected={selected} />
        </div>
      )}
      <div ref={scroller} className="relative isolate min-h-0 flex-1 overflow-y-auto px-2 pb-6">
        <span
          ref={glide}
          aria-hidden
          className="pointer-events-none absolute left-0 top-0 -z-10 rounded-control bg-brand-100 opacity-0 motion-safe:transition-[transform,opacity] motion-safe:duration-micro motion-safe:ease-out dark:bg-brand-500/30"
        />
        {loading ? <ListSkeleton height={rowPx} /> : null}
        {state ? <div className="p-4">{state}</div> : null}
        {state || loading ? null : (
          <>
            {list.folders.length > 0 ? (
              <ul aria-label="Folders">
                {list.folders.map((folder) => (
                  <FolderRow
                    key={folder.id}
                    folder={folder}
                    height={rowPx}
                    now={now}
                    onOpen={() => {
                      landing.current = 'first';
                      folder.open();
                    }}
                  />
                ))}
              </ul>
            ) : null}
            {groups.map((group, g) => (
              <section key={group.key} aria-label={group.label ?? 'Documents'}>
                {group.label ? (
                  <h2 className="sticky top-0 z-10 flex h-field items-center gap-2 bg-white px-2 text-supporting text-slate-600 dark:bg-slate-900 dark:text-slate-400">
                    {group.label}
                    {group.date ? <span className="tabular-nums">{group.date}</span> : null}
                  </h2>
                ) : null}
                {blocksOf(`${listKey}:${group.key}`, group.items, { start: starts[g]! }).map(
                  (block) => (
                    <LazyBlock
                      key={block.key}
                      root={scroller}
                      height={rem(block.items.length * rowPx)}
                      eager={inFirstScreen(block.start + list.folders.length, rowPx)}
                    >
                      {() => (
                        <ul>
                          {block.items.map((doc) => (
                            <DocumentRow
                              key={doc.id}
                              entry={documentEntryPropsFor(pane.documentViewProps, doc)}
                              {...(isSpace ? {} : { place: placeOf(doc) })}
                              now={now}
                              height={rowPx}
                              group={group.kind}
                              several={pane.selection.size > 1}
                            />
                          ))}
                        </ul>
                      )}
                    </LazyBlock>
                  ),
                )}
              </section>
            ))}
          </>
        )}
      </div>
    </section>
  );
}

function ListSkeleton({ height }: { height: number }) {
  return (
    <div aria-hidden>
      {Array.from({ length: 9 }, (_, i) => (
        <span key={i} className="flex items-center gap-3 px-2" style={{ height: rem(height) }}>
          <span className="h-chip w-9 rounded-control bg-slate-200 motion-safe:animate-pulse dark:bg-slate-800" />
          <span
            className="h-icon-chevron rounded-full bg-slate-200 motion-safe:animate-pulse dark:bg-slate-800"
            style={{ width: `${35 + ((i * 23) % 40)}%` }}
          />
        </span>
      ))}
    </div>
  );
}
