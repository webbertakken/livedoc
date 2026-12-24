'use client';

// The Explorer as one of its drawn designs (docs/specs/013-workspace/explorer-designs.md): the design's own frame and
// lists, over the state every design shares. Each design's code loads for the person who uses it, asked for as this
// module loads so it is there by the time the account has settled.
import './kit/kit.css';
import dynamic from 'next/dynamic';
import { LensAnnouncer } from '../lens/LensStates';
import { TitleHighlightProvider } from '../lens/TitleHighlight';
import { useExplorer } from '../ExplorerContext';
import { SectionsDrawer } from '../SectionsDrawer';
import { UploadListSlot } from '../file-drop/UploadListSlot';
import { ExplorerSidebar } from '../sidebar/ExplorerSidebar';
import type { DrawnDesign } from './explorer-design';
import { DesignDataProvider } from './kit/DesignData';
import { OverviewRows } from './kit/OverviewRows';
import { Peek } from './kit/Peek';
import { useStage } from './kit/useStage';

const DESIGNS = {
  daybook: dynamic(() => import('./daybook/Daybook').then((m) => m.Daybook), { ssr: false }),
  columns: dynamic(() => import('./columns/Columns').then((m) => m.Columns), { ssr: false }),
  index: dynamic(() => import('./index/IndexDesign').then((m) => m.IndexDesign), { ssr: false }),
  lightbox: dynamic(() => import('./lightbox/Lightbox').then((m) => m.Lightbox), { ssr: false }),
} as const;

export function DesignSurface({ design }: { design: DrawnDesign }) {
  useStage(design);
  const { lens, lensResult, selected, mobileNavOpen, setMobileNavOpen } = useExplorer();
  const Design = DESIGNS[design];
  return (
    <DesignDataProvider>
      {/* The lens's words marked in every listed name (explorer-filters.md "Matching"). */}
      <TitleHighlightProvider text={lensResult.text}>
        <Design />
        <LensAnnouncer
          input={lens.input}
          shown={lensResult.shown}
          total={lensResult.total}
          muted={lens.view === null || selected.kind === 'team'}
        />
        {mobileNavOpen ? (
          <SectionsDrawer onClose={() => setMobileNavOpen(false)}>
            <ExplorerSidebar overview={<OverviewRows />} />
          </SectionsDrawer>
        ) : null}
        <Peek />
        <UploadListSlot />
      </TitleHighlightProvider>
    </DesignDataProvider>
  );
}
