'use client';

import { useExplorer } from '../../ExplorerContext';
import { SIDEBAR_LABELS } from '../../sidebar/sidebar-structure';
import { LIBRARY_PLACES } from './library';

const PLACE =
  'flex shrink-0 cursor-default items-center gap-2 whitespace-nowrap rounded-control px-2.5 text-body transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-500 h-field pointer-coarse:min-h-11';

/** The Library's places on one line over the one shown (docs/specs/013-workspace/explorer-designs.md "Split"). */
export function LibraryTabs() {
  const { selected, go } = useExplorer();
  return (
    <nav
      aria-label={SIDEBAR_LABELS.library}
      className="shrink-0 overflow-x-auto border-b border-slate-200 px-3 dark:border-slate-700"
    >
      <ul className="flex min-h-12 items-center gap-1">
        {LIBRARY_PLACES.map(({ kind, label, Icon }) => {
          const current = selected.kind === kind;
          return (
            <li key={kind}>
              <button
                type="button"
                aria-current={current ? 'page' : undefined}
                onClick={() => go({ kind })}
                className={`${PLACE} ${
                  current
                    ? 'bg-brand-100 text-brand-800 dark:bg-brand-500/30 dark:text-brand-50'
                    : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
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
    </nav>
  );
}
