'use client';

// The Daybook's title: today's date on the landing, else the way to the place, its last step the title.
import { ChevronRightIcon } from '@livedoc/ui';
import { useRelativeNow } from '@/lib/relative-time';
import { useExplorer } from '../../ExplorerContext';
import { TeamPageLink } from '../kit/TeamPageLink';
import { usePlaceCrumbs } from '../kit/usePlaceCrumbs';
import type { DesignList } from '../kit/useDesignList';

export function DaybookTitle({ list }: { list: DesignList }) {
  const { selected } = useExplorer();
  const now = useRelativeNow();
  const { title, crumbs } = usePlaceCrumbs(list);
  const heading =
    selected.kind === 'home' && !list.narrowed
      ? new Date(now).toLocaleDateString('en-GB', {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
        })
      : selected.kind === 'all'
        ? 'Folders'
        : title;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2">
      {crumbs.length > 0 ? (
        <nav aria-label="Breadcrumb" className="flex min-w-0 flex-wrap items-center gap-x-1">
          {crumbs.map((crumb) => (
            <span key={crumb.name} className="flex items-center gap-1">
              <button
                type="button"
                onClick={crumb.open}
                className="daybook-title rounded-control text-slate-500 underline-offset-4 hover:text-slate-900 hover:underline focus-visible:outline-2 focus-visible:outline-brand-500 dark:text-slate-400 dark:hover:text-slate-50"
              >
                {crumb.name}
              </button>
              <span aria-hidden className="text-slate-400">
                <ChevronRightIcon size={16} />
              </span>
            </span>
          ))}
        </nav>
      ) : null}
      <h1 className="daybook-title min-w-0 truncate text-slate-900 dark:text-slate-50">
        {heading}
      </h1>
      <span className="ml-2 empty:hidden">
        <TeamPageLink />
      </span>
    </div>
  );
}
