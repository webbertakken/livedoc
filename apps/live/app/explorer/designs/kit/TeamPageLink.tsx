'use client';

import { TeamIcon } from '@/components/primitives/explorer-icons';
import { useExplorer } from '../../ExplorerContext';
import { explorerPathFor } from '../../routes';
import { useExplorerRouter } from '../useExplorerRouter';
import { TEAM_PAGE_PARAM, TEAM_PAGE_VALUE } from '../../team-place';

/** In a team, the way to its members and settings, and back to its documents. */
export function TeamPageLink({ onPage = false }: { onPage?: boolean }) {
  const { selected } = useExplorer();
  const router = useExplorerRouter();
  if (selected.kind !== 'team') return null;
  const home = explorerPathFor(selected);
  return (
    <button
      type="button"
      onClick={() => router.push(onPage ? home : `${home}&${TEAM_PAGE_PARAM}=${TEAM_PAGE_VALUE}`)}
      className="inline-flex min-h-field shrink-0 items-center gap-2 rounded-control border border-slate-300 bg-white px-3 text-body text-slate-700 transition-colors hover:border-slate-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-slate-500"
    >
      <TeamIcon />
      {onPage ? 'Documents' : 'Members and Settings'}
    </button>
  );
}
