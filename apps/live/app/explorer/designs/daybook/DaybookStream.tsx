'use client';

// The Daybook's page (docs/specs/013-workspace/explorer-designs.md "Daybook"): a title, what is at hand, then every
// document under the day, week or month it last changed, each named in the margin, the year's ribbon at the side.
import { useCallback, useMemo, useRef, type CSSProperties, type ReactNode } from 'react';
import { useRelativeNow } from '@/lib/relative-time';
import { useExplorer } from '../../ExplorerContext';
import { documentEntryPropsFor } from '../../explorer-view-props';
import type { PaneModel } from '../../usePaneModel';
import { ViewInfo } from '../../ViewInfo';
import type { PaneDocument } from '../../views';
import { blocksOf, inFirstScreen, LazyBlock, startsOf } from '../kit/LazyGroups';
import { useListState } from '../kit/ListState';
import { FilterChips, FilterToggle, useFilters } from '../kit/Filters';
import { OriginSwitch } from '../kit/OriginSwitch';
import { usePlaceOf } from '../kit/places';
import { rem, textPx } from '../kit/text-size';
import { groupByTime, type TimeGroup } from '../kit/time-groups';
import type { DesignList } from '../kit/useDesignList';
import { AtHand } from './AtHand';
import { DaybookFolders } from './DaybookFolders';
import { DaybookRow } from './DaybookRow';
import { DaybookTitle } from './DaybookTitle';
import { YearRibbon } from './YearRibbon';

/** A row's height, its gap included; the CSS of DaybookRow draws exactly this. */
export const DAYBOOK_ROW_PX = 60;
/** Fewer documents than this need no ribbon to find one's way. */
const RIBBON_FROM = 12;

const BEST_MATCHES: TimeGroup = {
  key: 'best',
  kind: 'month',
  label: 'Best matches',
  date: null,
  from: 0,
};

const ORIGIN_LOOK = {
  host: 'h-row gap-4',
  choice: 'h-full',
  chosen: 'text-slate-900 dark:text-slate-50',
  mark: 'border-b-2 border-brand-700 dark:border-brand-400',
  count: 'text-supporting text-slate-500 dark:text-slate-400',
} as const;

export function DaybookStream({ list, pane }: { list: DesignList; pane: PaneModel }) {
  const { selected, loading, lensResult } = useExplorer();
  const now = useRelativeNow();
  const placeOf = usePlaceOf();
  const stream = useRef<HTMLDivElement>(null);
  const state = useListState(list, pane.imports.toolbar);
  // Words in the search order the list by how well it matches, so it is one group and never cut into days.
  const ranked = list.narrowed && lensResult.text.length > 0;
  const groups = useMemo<(TimeGroup & { items: PaneDocument[] })[]>(
    () =>
      ranked ? [{ ...BEST_MATCHES, items: list.documents }] : groupByTime(list.documents, now),
    [ranked, list.documents, now],
  );
  const landing = selected.kind === 'home';
  const filters = useFilters();
  const ribbon = !loading && !state && !ranked && list.documents.length >= RIBBON_FROM;

  /** Goes to the newest document changed in or before a week, and says where that is. */
  const jumpTo = useCallback(
    (until: number) => {
      let index = -1;
      const group = groups.find((g) => {
        index = g.items.findIndex((d) => d.savedAt < until);
        return index !== -1;
      });
      const section =
        group && stream.current?.querySelector<HTMLElement>(`[data-group="${group.key}"]`);
      if (!group || !section) return;
      const rows = section.querySelector<HTMLElement>('[data-rows]') ?? section;
      const top =
        rows.getBoundingClientRect().top + window.scrollY + index * textPx(DAYBOOK_ROW_PX);
      window.scrollTo(0, Math.max(0, top - 96));
      // Drawn by now or on the next frame: the jump brought it near.
      const id = group.items[index]!.id;
      window.setTimeout(() => {
        const row = stream.current?.querySelector(`[data-explorer-document="${CSS.escape(id)}"]`);
        row?.classList.remove('daybook-landed');
        void (row as HTMLElement | null)?.offsetWidth;
        row?.classList.add('daybook-landed');
      }, 60);
    },
    [groups],
  );

  const starts = useMemo(() => startsOf(groups), [groups]);
  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_var(--daybook-ribbon)] lg:gap-6">
      <div>
        <Margin>
          <div className="mb-8 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
            <DaybookTitle list={list} />
            <div className="flex flex-wrap items-center gap-x-3">
              <OriginSwitch origin={list.origin} counts={list.counts} look={ORIGIN_LOOK} />
              <FilterToggle open={filters.open} onToggle={filters.toggle} />
            </div>
          </div>
          <FilterChips open={filters.open} />
          <ViewInfo selected={selected} />
        </Margin>
        {landing && !state && list.origin === 'all' && !list.narrowed ? (
          <AtHand pane={pane} />
        ) : null}
        <DaybookFolders list={list} />
        {selected.kind === 'all' && !list.narrowed && list.documents.length > 0 ? (
          <Margin>
            <h2 className="mb-2 border-t border-slate-200 pt-5 text-body text-slate-500 dark:border-slate-700 dark:text-slate-400">
              Not in a folder
            </h2>
          </Margin>
        ) : null}
        {state ? (
          <Margin>{state}</Margin>
        ) : loading ? (
          <StreamSkeleton />
        ) : (
          <div ref={stream} className="daybook-stream">
            {groups.map((group, g) => {
              const start = starts[g]!;
              return (
                <section
                  key={group.key}
                  data-group={group.key}
                  aria-label={group.date ? `${group.label}, ${group.date}` : group.label}
                  className="pb-4 sm:grid sm:grid-cols-[var(--daybook-margin)_minmax(0,1fr)] sm:gap-x-6"
                >
                  <MarginLabel group={group} />
                  <div data-rows="">
                    {blocksOf(group.key, group.items, { start }).map((block) => (
                      <LazyBlock
                        key={block.key}
                        height={rem(block.items.length * DAYBOOK_ROW_PX)}
                        eager={inFirstScreen(block.start, DAYBOOK_ROW_PX)}
                      >
                        {() => (
                          <ul>
                            {block.items.map((doc: PaneDocument, i) => (
                              <DaybookRow
                                key={doc.id}
                                entry={documentEntryPropsFor(pane.documentViewProps, doc)}
                                place={placeOf(doc)}
                                group={group}
                                now={now}
                                style={{ '--row': Math.min(start + i, 10) } as CSSProperties}
                                showPlace={selected.kind !== 'folder' && selected.kind !== 'all'}
                              />
                            ))}
                          </ul>
                        )}
                      </LazyBlock>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </div>
      {ribbon ? (
        <YearRibbon documents={list.documents} now={now} stream={stream} onJump={jumpTo} />
      ) : null}
    </div>
  );
}

/** Content that keeps clear of the margin, where nothing is named in it. */
export function Margin({ children }: { children: ReactNode }) {
  return <div className="daybook-indent">{children}</div>;
}

const LABEL =
  'mb-1 flex items-baseline gap-2 sm:sticky sm:top-20 sm:mb-0 sm:block sm:self-start sm:pt-2.5';

function MarginLabel({ group }: { group: TimeGroup }) {
  const today = group.label === 'Today';
  return (
    <h2 className={`${LABEL} text-body text-slate-900 dark:text-slate-50`}>
      <span className="relative">
        {today ? (
          <span
            aria-hidden
            className="absolute -left-4 top-1/2 size-2 -translate-y-1/2 rounded-full bg-[var(--daybook-today)] max-sm:-left-3 max-sm:size-1.5"
          />
        ) : null}
        {group.label}
      </span>
      {group.date ? (
        <span className="block text-supporting tabular-nums text-slate-500 dark:text-slate-400">
          {group.date}
        </span>
      ) : null}
    </h2>
  );
}

/** A section of the page named in the margin, as the days are. */
export function MarginSection({
  label,
  onOpen,
  children,
}: {
  label: string;
  /** Where the named thing opens, when it is a place. */
  onOpen?: () => void;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={label}
      className="pb-8 sm:grid sm:grid-cols-[var(--daybook-margin)_minmax(0,1fr)] sm:gap-x-6"
    >
      <div className={`${LABEL.replace('sm:pt-2.5', '')} max-sm:mb-2`}>
        <h2 className="text-body text-slate-900 dark:text-slate-50">
          {onOpen ? (
            <button
              type="button"
              onClick={onOpen}
              className="rounded-control text-left underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
            >
              {label}
            </button>
          ) : (
            label
          )}
        </h2>
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

function StreamSkeleton() {
  return (
    <div aria-hidden className="daybook-indent">
      {Array.from({ length: 9 }, (_, i) => (
        <div key={i} className="flex h-[60px] items-center gap-4 px-2">
          <span className="h-11 w-[4.5rem] rounded-control bg-slate-200/70 motion-safe:animate-pulse dark:bg-slate-800" />
          <span className="flex flex-1 flex-col gap-2">
            <span
              className="h-icon-chevron rounded-full bg-slate-200/70 motion-safe:animate-pulse dark:bg-slate-800"
              style={{ width: `${32 + ((i * 17) % 30)}%` }}
            />
            <span className="h-2.5 w-1/5 rounded-full bg-slate-200/50 dark:bg-slate-800/60" />
          </span>
        </div>
      ))}
    </div>
  );
}
