'use client';

import { useExplorer } from '../../ExplorerContext';
import { SIDEBAR_LABELS } from '../../sidebar/sidebar-structure';
import { LIBRARY_PLACES } from './library';

const PLACE =
  'flex shrink-0 cursor-default items-center gap-3 rounded-control px-2 text-body transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-500 max-md:min-h-11 md:h-field';

/** The Library's places as a column; on a phone, a line of them over the one shown. */
export function LibraryColumn() {
  const { selected, go } = useExplorer();
  return (
    <section
      data-column=""
      aria-label={SIDEBAR_LABELS.library}
      className="columns-column flex shrink-0 border-slate-200 max-md:overflow-x-auto max-md:border-b md:w-52 md:flex-col md:border-r dark:border-slate-700"
    >
      <h2 className="flex h-12 shrink-0 items-center px-4 text-panel-title max-md:hidden">
        {SIDEBAR_LABELS.library}
      </h2>
      <ul className="flex gap-1 px-2 max-md:py-1 md:flex-col md:gap-0">
        {LIBRARY_PLACES.map(({ kind, label, Icon }) => {
          const current = selected.kind === kind;
          return (
            <li key={kind} data-column-row="" data-name={label}>
              <button
                type="button"
                data-row-focus=""
                aria-current={current ? 'page' : undefined}
                onClick={() => go({ kind })}
                className={`${PLACE} w-full whitespace-nowrap ${
                  current
                    ? 'bg-brand-100 text-brand-800 dark:bg-brand-500/30 dark:text-brand-50'
                    : 'text-slate-900 hover:bg-slate-100 dark:text-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <span aria-hidden className={current ? '' : 'text-slate-500 dark:text-slate-400'}>
                  <Icon />
                </span>
                {label}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
