'use client';

// What stands in a list's place when there is no list (docs/specs/013-workspace/explorer-designs.md "Everyone else"):
// a failed read, the first run's welcome, nothing that matches, nothing of this origin, or an empty place.
import { lazy, Suspense, type ReactNode } from 'react';
import { Button, EmptyState } from '@livedoc/ui';
import {
  DocumentIcon,
  PencilIcon,
  SparkleIcon,
  TeamIcon,
} from '@/components/primitives/explorer-icons';
import { GridSkeleton } from '@/components/panels/home/HomeSkeletons';
import { HelpArticleLink } from '@/components/primitives/HelpArticleLink';
import { useExplorer } from '../../ExplorerContext';
import { EmptyPane } from '../../ExplorerEmptyState';
import { useFirstRun } from '../../home/useFirstRun';
import { FilteredEmpty, LoadFailed } from '../../lens/LensStates';
import { setOrigin, type DocumentOrigin } from './origin';
import type { DesignList } from './useDesignList';

const HomeWelcome = lazy(() =>
  import('@/components/panels/home/HomeWelcome').then((m) => ({ default: m.HomeWelcome })),
);

const NONE_OF: Record<DocumentOrigin, { icon: ReactNode; title: string; description: string }> = {
  you: {
    icon: <PencilIcon size={20} />,
    title: 'Nothing by you here',
    description: 'Documents you make by hand land here.',
  },
  generated: {
    icon: <SparkleIcon size={20} />,
    title: 'Nothing generated here',
    description:
      'Documents your AI tools make for you, through MCP or the command line, land here.',
  },
  others: {
    icon: <TeamIcon />,
    title: 'Nothing from others here',
    description: 'Documents shared with you or made by your team land here.',
  },
};

/** The state in the list's place, or null when there is a list to draw. */
export function useListState(list: DesignList, importToolbar: ReactNode): ReactNode | null {
  const { loading, failedReads, selected, ownerId, refreshPersonal, lens } = useExplorer();
  const { firstRun, offerSignIn } = useFirstRun();
  if (loading) return null;
  if (selected.kind === 'shared' ? failedReads.shared : failedReads.documents)
    return <LoadFailed onRetry={() => (ownerId ? void refreshPersonal(ownerId) : undefined)} />;
  if (firstRun && selected.kind === 'home')
    return (
      <Suspense fallback={<GridSkeleton />}>
        <HomeWelcome offerSignIn={offerSignIn} importToolbar={importToolbar} />
      </Suspense>
    );
  if (list.bare) return <EmptyPane selected={selected} />;
  if (list.documents.length > 0 || list.folders.length > 0) return null;
  if (list.origin !== 'all' && list.counts.all > 0) {
    const none = NONE_OF[list.origin];
    return (
      <EmptyState icon={none.icon} title={none.title} description={none.description}>
        <div className="flex items-center justify-center gap-2">
          <Button size="sm" onClick={() => setOrigin('all')}>
            Show All
          </Button>
          {list.origin === 'generated' ? (
            <HelpArticleLink article="connectAiTool" variant="button" />
          ) : null}
        </div>
      </EmptyState>
    );
  }
  if (list.narrowed)
    return <FilteredEmpty issues={lens.parsed.issues} onClear={() => lens.setInput('')} />;
  return (
    <EmptyState
      icon={<DocumentIcon size={20} />}
      title="No documents here"
      description="Make one, or move one in."
    />
  );
}
