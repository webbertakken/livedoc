'use client';

// A page with no list of documents of its own (docs/specs/013-workspace/explorer-designs.md "Pages with no list of
// documents"): its title, its actions and Classic's pane, in the design's frame and palette.
import { TimelineControls } from '@livedoc/ui';
import { HelpArticleLink } from '@/components/primitives/HelpArticleLink';
import { ListView } from '../../views';
import { PaneSections } from '../../PaneSections';
import { useExplorer } from '../../ExplorerContext';
import { TeamPageLink } from './TeamPageLink';
import type { PaneModel } from '../../usePaneModel';

export function SectionPage({ pane, titled = true }: { pane: PaneModel; titled?: boolean }) {
  const { selected, paneTitle } = useExplorer();
  const { tagsPage } = pane;
  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        {titled && !pane.teamNotFound ? (
          <h1 className="min-w-0 truncate text-page-title text-slate-900 dark:text-slate-50">
            {tagsPage.title ?? paneTitle}
          </h1>
        ) : (
          <span />
        )}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {selected.kind === 'timeline' ? (
            <TimelineControls controls={pane.timeline.controls} />
          ) : null}
          {tagsPage.headerActions}
          <TeamPageLink onPage />
          {pane.sectionHelp ? (
            <HelpArticleLink article={pane.sectionHelp} variant="button" />
          ) : null}
        </div>
      </div>
      <PaneSections
        pane={pane}
        renderDocuments={(documents) => (
          <ListView {...pane.documentViewProps} folders={[]} documents={documents} showOwner />
        )}
        renderList={() => null}
      />
    </>
  );
}
