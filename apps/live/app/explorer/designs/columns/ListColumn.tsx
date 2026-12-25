'use client';

// The column of a place with no folders in it (docs/specs/013-workspace/explorer-designs.md "Columns"): Recent, the two
// halves by whose hand, Favourites, Shared With Me or a search, in groups named as people remember time.
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { useRelativeNow } from '@/lib/relative-time';
import { useExplorer } from '../../ExplorerContext';
import { documentEntryPropsFor } from '../../explorer-view-props';
import type { PaneModel } from '../../usePaneModel';
import { FilterChips, FilterToggle, useFilters } from '../kit/Filters';
import { blocksOf, inFirstScreen, LazyBlock, startsOf } from '../kit/LazyGroups';
import { OriginSwitch } from '../kit/OriginSwitch';
import { usePlaceOf } from '../kit/places';
import { rem } from '../kit/text-size';
import { groupByTime } from '../kit/time-groups';
import type { DesignList } from '../kit/useDesignList';
import { useGlide } from '../kit/useGlide';
import { usePlaceCrumbs } from '../kit/usePlaceCrumbs';
import { useActiveDocument } from './active';
import { ColumnRow, LIST_ROW_PX } from './ColumnRow';
import { COLUMN_MARK, ColumnSkeleton } from './FolderColumnView';

export const ORIGIN_LOOK = {
  host: 'gap-0.5',
  choice: 'h-chip rounded-control px-2',
  chosen: 'text-brand-800 dark:text-brand-50',
  mark: 'rounded-control bg-brand-100 dark:bg-brand-500/30',
  count: 'text-supporting text-slate-600 dark:text-slate-300',
} as const;

export function ListColumn({
  list,
  pane,
  state,
}: {
  list: DesignList;
  pane: PaneModel;
  state: ReactNode | null;
}) {
  const { selected, loading, lensResult } = useExplorer();
  const now = useRelativeNow();
  const placeOf = usePlaceOf();
  const filters = useFilters();
  const { title } = usePlaceCrumbs(list);
  const scroller = useRef<HTMLDivElement>(null);
  const active = useActiveDocument();
  // Another origin is another list: it starts at its top.
  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 0;
  }, [list.origin]);
  const glide = useGlide(scroller, '[data-current="true"]', `${active} ${list.documents.length}`);
  const ranked = list.narrowed && lensResult.text.length > 0;
  const groups = useMemo(
    () =>
      ranked
        ? [{ key: 'best', kind: null, label: 'Best matches', date: null, items: list.documents }]
        : groupByTime(list.documents, now),
    [ranked, list.documents, now],
  );
  const starts = useMemo(() => startsOf(groups), [groups]);
  return (
    <section
      data-column=""
      aria-label={title}
      className={`columns-column flex min-h-0 min-w-0 shrink-0 flex-col border-r border-slate-200 max-lg:flex-1 max-lg:shrink dark:border-slate-700 ${
        state ? 'flex-1' : 'lg:w-[26rem]'
      }`}
    >
      <div className="flex h-12 shrink-0 items-center gap-2 pl-4 pr-2">
        <h1 className="truncate text-panel-title">{selected.kind === 'home' ? 'Recent' : title}</h1>
        <span className="ml-auto">
          <FilterToggle open={filters.open} onToggle={filters.toggle} />
        </span>
      </div>
      <div className="shrink-0 overflow-x-auto px-3 pb-2">
        <OriginSwitch origin={list.origin} counts={list.counts} look={ORIGIN_LOOK} />
      </div>
      {filters.open ? (
        <div className="shrink-0 px-3">
          <FilterChips open />
        </div>
      ) : null}
      <div ref={scroller} className="relative isolate min-h-0 flex-1 overflow-y-auto px-2 pb-6">
        <span ref={glide} aria-hidden className={COLUMN_MARK} />
        {loading ? <ColumnSkeleton height={LIST_ROW_PX} /> : null}
        {state ? <div className="p-4">{state}</div> : null}
        {state || loading
          ? null
          : groups.map((group, g) => (
              <section key={group.key} aria-label={group.label}>
                <h2 className="sticky top-0 z-10 flex h-field items-center gap-2 bg-white px-2 text-supporting text-slate-600 dark:bg-slate-900 dark:text-slate-400">
                  {group.label}
                  {group.date ? <span className="tabular-nums">{group.date}</span> : null}
                </h2>
                {blocksOf(group.key, group.items, { start: starts[g]! }).map((block) => {
                  return (
                    <LazyBlock
                      key={block.key}
                      root={scroller}
                      height={rem(block.items.length * LIST_ROW_PX)}
                      eager={inFirstScreen(block.start, LIST_ROW_PX)}
                    >
                      {() => (
                        <ul>
                          {block.items.map((doc) => (
                            <ColumnRow
                              key={doc.id}
                              entry={documentEntryPropsFor(pane.documentViewProps, doc)}
                              place={placeOf(doc)}
                              now={now}
                              height={LIST_ROW_PX}
                              group={group.kind}
                              several={pane.selection.size > 1}
                            />
                          ))}
                        </ul>
                      )}
                    </LazyBlock>
                  );
                })}
              </section>
            ))}
      </div>
    </section>
  );
}
