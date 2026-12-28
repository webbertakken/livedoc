'use client';

// The Index's table (docs/specs/013-workspace/explorer-designs.md "Index"): a row a document, every column sortable,
// and rows that stay glide to their new place as the list answers what is typed.
import { useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import { ChevronDownIcon } from '@livedoc/ui';
import { useRelativeNow } from '@/lib/relative-time';
import { useExplorer } from '../../ExplorerContext';
import { COLUMN_HEADERS_ATTRIBUTE } from '../../place-menu/place-menu-spot';
import type { PaneModel } from '../../usePaneModel';
import { ViewInfo } from '../../ViewInfo';
import { FilterChips, FilterToggle, useFilters } from '../kit/Filters';
import { blocksOf, inFirstScreen, LazyBlock } from '../kit/LazyGroups';
import { OriginSwitch } from '../kit/OriginSwitch';
import { rem } from '../kit/text-size';
import type { DesignList } from '../kit/useDesignList';
import { TeamPageLink } from '../kit/TeamPageLink';
import { useEntries } from '../kit/useEntries';
import { usePlaceCrumbs } from '../kit/usePlaceCrumbs';
import { IndexFolders } from './IndexFolders';
import { IndexRowView } from './IndexRowView';
import type { IndexColumn } from './table';
import type { IndexRows } from './useIndexRows';

export const INDEX_ROW_PX = 40;
/** A row farther than this fades in where it lands: gliding past a screenful says nothing. */
const GLIDE_ROWS = 14;
const GLIDE_MS = 160;

export const INDEX_GRID =
  'grid grid-cols-[minmax(0,1fr)_4.5rem] items-center gap-x-4 md:grid-cols-[minmax(0,2.2fr)_minmax(0,1.2fr)_6.5rem_5.5rem]';

const ORIGIN_LOOK = {
  host: 'gap-4 max-sm:gap-3',
  choice: 'px-1 h-row',
  chosen: 'text-slate-900 dark:text-slate-50',
  mark: 'index-chosen',
  count: 'text-supporting text-slate-600 dark:text-slate-300',
} as const;

const HEADERS: { column: IndexColumn; label: string; className: string }[] = [
  { column: 'name', label: 'Name', className: '' },
  { column: 'place', label: 'Place', className: 'max-md:hidden' },
  { column: 'maker', label: 'Made by', className: 'max-md:hidden' },
  { column: 'changed', label: 'Changed', className: 'justify-end' },
];

export function IndexTable({
  list,
  index,
  pane,
  state,
}: {
  list: DesignList;
  index: IndexRows;
  pane: PaneModel;
  state: ReactNode | null;
}) {
  const { loading, selected } = useExplorer();
  const now = useRelativeNow();
  const entryOf = useEntries(pane.documentViewProps);
  const filters = useFilters();
  const { title, crumbs } = usePlaceCrumbs(list);
  const body = useRef<HTMLDivElement>(null);
  const { rows, active, sort } = index;
  useGlidingRows(body, index.documents);
  const blocks = useMemo(() => blocksOf('rows', rows), [rows]);
  return (
    <>
      <div className="pt-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pb-2">
          <nav aria-label="Breadcrumb" className="flex min-w-0 items-baseline gap-2">
            {crumbs.map((crumb) => (
              <span key={crumb.name} className="flex items-baseline gap-2 text-body">
                <button
                  type="button"
                  onClick={crumb.open}
                  className="rounded-control text-slate-600 underline-offset-2 hover:text-slate-900 hover:underline focus-visible:outline-2 focus-visible:outline-brand-500 dark:text-slate-300 dark:hover:text-slate-50"
                >
                  {crumb.name}
                </button>
                <span aria-hidden className="text-slate-400">
                  /
                </span>
              </span>
            ))}
            <h1 className="truncate text-panel-title">{title}</h1>
          </nav>
          <TeamPageLink />
          <div className="ml-auto flex min-w-0 items-center gap-2 overflow-x-auto max-sm:ml-0 max-sm:w-full">
            <OriginSwitch origin={list.origin} counts={list.counts} look={ORIGIN_LOOK} />
            <span className="lg:hidden">
              <FilterToggle open={filters.open} onToggle={filters.toggle} />
            </span>
          </div>
        </div>
        <div className="lg:hidden">
          <FilterChips open={filters.open} />
        </div>
        <ViewInfo selected={selected} />
        {loading || state ? null : <IndexFolders list={list} />}
      </div>
      {state ? null : (
        <div
          {...{ [COLUMN_HEADERS_ATTRIBUTE]: '' }}
          className={`${INDEX_GRID} sticky top-14 z-20 h-field bg-white max-md:top-26 dark:bg-slate-900 border-b border-slate-200 px-2 text-supporting text-slate-600 dark:border-slate-700 dark:text-slate-300`}
        >
          {HEADERS.map(({ column, label, className }) => {
            const on = sort?.column === column;
            return (
              <button
                key={column}
                type="button"
                aria-label={`Sort by ${label.toLowerCase()}${on ? (sort.descending ? ', descending' : ', ascending') : ''}`}
                onClick={() => index.sortBy(column)}
                className={`flex h-full items-center gap-1 rounded-control text-left hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-brand-500 dark:hover:text-slate-50 ${on ? 'font-medium text-slate-900 dark:text-slate-50' : ''} ${className}`}
              >
                {label}
                <span
                  aria-hidden
                  className={`transition-transform ${on ? '' : 'opacity-0'} ${on && !sort.descending ? 'rotate-180' : ''}`}
                >
                  <ChevronDownIcon size={10} />
                </span>
              </button>
            );
          })}
        </div>
      )}
      {/* The active row, said as it moves: the caret stays in the field. */}
      <p role="status" aria-live="polite" className="sr-only">
        {active && !loading ? `${active.document.name}, ${active.place}` : ''}
      </p>
      {loading ? <TableSkeleton /> : null}
      {state ? <div className="pt-6">{state}</div> : null}
      {!loading && !state ? (
        <div ref={body} data-index-rows="">
          {blocks.map((block) => {
            return (
              <LazyBlock
                key={block.key}
                height={rem(block.items.length * INDEX_ROW_PX)}
                eager={inFirstScreen(block.start, INDEX_ROW_PX)}
              >
                {() => (
                  <ul>
                    {block.items.map((row) => (
                      <IndexRowView
                        key={row.document.id}
                        row={row}
                        entry={entryOf(row.document)}
                        active={row === active}
                        several={pane.selection.size > 0}
                        now={now}
                        onActive={index.setActive}
                        showPlace={selected.kind !== 'folder' && selected.kind !== 'all'}
                      />
                    ))}
                  </ul>
                )}
              </LazyBlock>
            );
          })}
        </div>
      ) : null}
    </>
  );
}

/** Rows that stay when the list changes glide from where they stood. Uniform rows make that arithmetic: no measuring. */
function useGlidingRows(
  body: React.RefObject<HTMLDivElement | null>,
  documents: readonly { id: string }[],
) {
  const before = useRef<Map<string, number> | null>(null);
  useLayoutEffect(() => {
    const was = before.current;
    before.current = new Map(documents.map((d, i) => [d.id, i]));
    if (!was || !body.current) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (document.documentElement.classList.contains('reduce-motion')) return;
    for (const row of body.current.querySelectorAll<HTMLElement>('[data-explorer-document]')) {
      const id = row.getAttribute('data-explorer-document')!;
      const from = was.get(id);
      const to = before.current.get(id)!;
      if (from === to) continue;
      const far = from === undefined || Math.abs(from - to) > GLIDE_ROWS;
      row.animate(
        far
          ? [{ opacity: 0 }, { opacity: 1 }]
          : [
              { transform: `translateY(${rem((from - to) * INDEX_ROW_PX)})` },
              { transform: 'none' },
            ],
        { duration: GLIDE_MS, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
      );
    }
  }, [body, documents]);
}

function TableSkeleton() {
  return (
    <div aria-hidden>
      {Array.from({ length: 14 }, (_, i) => (
        <span key={i} className="flex h-10 items-center gap-3 px-2">
          <span className="h-chip w-9 rounded-control bg-slate-100 motion-safe:animate-pulse dark:bg-slate-800" />
          <span
            className="h-icon-chevron rounded-full bg-slate-100 motion-safe:animate-pulse dark:bg-slate-800"
            style={{ width: `${22 + ((i * 19) % 26)}%` }}
          />
        </span>
      ))}
    </div>
  );
}
