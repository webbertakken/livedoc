'use client';

// The Index's left side (docs/specs/013-workspace/explorer-designs.md "Index"): the places, then what the list can be
// narrowed by, each choice with how many documents it holds.
import { useMemo } from 'react';
import { CheckIcon } from '@livedoc/ui';
import {
  DocumentIcon,
  InboxIcon,
  ShareIcon,
  StarIcon,
  TimelineIcon,
} from '@/components/primitives/explorer-icons';
import { useRelativeNow } from '@/lib/relative-time';
import { useExplorer } from '../../ExplorerContext';
import { chooseChipValue } from '../../lens/field-model';
import { inboxBadge } from '../../sidebar/inbox-badge';
import { ExplorerSidebar } from '../../sidebar/ExplorerSidebar';
import { SidebarRow } from '../../sidebar/SidebarRow';
import { EVERYTHING_LABEL } from '../kit/OverviewRows';
import type { DesignList } from '../kit/useDesignList';
import { facetsOf } from './table';

export function IndexRail({ list }: { list: DesignList }) {
  const { lens, ownerId } = useExplorer();
  const now = useRelativeNow();
  const facets = useMemo(
    () => (list.lists ? facetsOf(list.documents, ownerId ?? '', now) : []),
    [list.lists, list.documents, ownerId, now],
  );
  const set = lens.parsed.lens.filters;
  // A choice in force stays listed though every document now holds it, so it can be taken back where it was made.
  const chosen = (dimension: (typeof facets)[number]['dimension'], value: string) =>
    (set[dimension] as readonly string[]).includes(value);
  return (
    <aside
      aria-label="Places and filters"
      className="sticky top-14 hidden max-h-[calc(100dvh-3.5rem)] w-52 shrink-0 self-start overflow-y-auto pb-8 pt-6 lg:block"
    >
      <ExplorerSidebar overview={<Overview />} />
      {facets.length > 0 || Object.values(set).some((v) => v.length > 0) ? (
        <div className="mt-6 flex flex-col gap-4 px-2">
          {facets.map((facet) => (
            <fieldset key={facet.dimension}>
              <legend className="mb-1 text-supporting text-slate-600 dark:text-slate-300">
                {facet.label}
              </legend>
              {facet.values.map(({ value, label, count }) => {
                const on = chosen(facet.dimension, value);
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={on}
                    onClick={() =>
                      lens.setInput(
                        chooseChipValue(lens.input, facet.dimension, value, lens.context),
                      )
                    }
                    className="-mx-1 flex min-h-row w-[calc(100%+0.5rem)] items-center gap-2 rounded-control px-1 text-left text-body hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-brand-500 dark:hover:bg-slate-800"
                  >
                    <span
                      aria-hidden
                      className={`flex size-icon-row items-center justify-center rounded-control border ${on ? 'border-brand-700 bg-brand-700 text-white dark:border-brand-600 dark:bg-brand-600' : 'border-slate-400 dark:border-slate-500'}`}
                    >
                      {on ? <CheckIcon size={10} /> : null}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{label}</span>
                    <span className="text-supporting tabular-nums text-slate-600 dark:text-slate-300">
                      {count}
                    </span>
                  </button>
                );
              })}
            </fieldset>
          ))}
          {lens.input.trim() ? (
            <button
              type="button"
              onClick={() => lens.setInput('')}
              className="self-start rounded-control text-body underline underline-offset-2 hover:no-underline focus-visible:outline-2 focus-visible:outline-brand-500"
            >
              Clear all
            </button>
          ) : null}
        </div>
      ) : null}
    </aside>
  );
}

function Overview() {
  const { selected, go, shared, activity, favouriteIds, everything } = useExplorer();
  return (
    <>
      <SidebarRow
        icon={<DocumentIcon />}
        label={EVERYTHING_LABEL}
        textLabel={EVERYTHING_LABEL}
        selected={selected.kind === 'home' || selected.kind === 'search'}
        onActivate={() => go({ kind: 'home' })}
        depth={0}
        badge={everything.length}
        quietBadge
      />
      <SidebarRow
        icon={<StarIcon />}
        label="Favourites"
        textLabel="Favourites"
        selected={selected.kind === 'favourites'}
        onActivate={() => go({ kind: 'favourites' })}
        depth={0}
        badge={favouriteIds.size || undefined}
        quietBadge
      />
      <SidebarRow
        icon={<ShareIcon />}
        label="Shared With Me"
        textLabel="Shared With Me"
        selected={selected.kind === 'shared'}
        onActivate={() => go({ kind: 'shared' })}
        depth={0}
        badge={shared.length || undefined}
        quietBadge
      />
      <SidebarRow
        icon={<InboxIcon />}
        label="Inbox"
        textLabel="Inbox"
        selected={selected.kind === 'inbox'}
        onActivate={() => go({ kind: 'inbox' })}
        depth={0}
        badge={inboxBadge(activity) || undefined}
      />
      <SidebarRow
        icon={<TimelineIcon />}
        label="Timeline"
        textLabel="Timeline"
        selected={selected.kind === 'timeline'}
        onActivate={() => go({ kind: 'timeline' })}
        depth={0}
      />
    </>
  );
}
