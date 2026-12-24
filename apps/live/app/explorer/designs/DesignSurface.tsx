'use client';

// The Explorer as one of its drawn designs (docs/specs/013-workspace/explorer-designs.md): the design's own frame and
// lists, over the state every design shares. Each design's code loads for the person who uses it (design-code.ts).
import './kit/kit.css';
import dynamic from 'next/dynamic';
import { useEffect, useRef } from 'react';
import { LensAnnouncer } from '../lens/LensStates';
import { TitleHighlightProvider } from '../lens/TitleHighlight';
import { useExplorer } from '../ExplorerContext';
import { SectionsDrawer } from '../SectionsDrawer';
import { UploadListSlot } from '../file-drop/UploadListSlot';
import { ExplorerSidebar } from '../sidebar/ExplorerSidebar';
import { DESIGN_CODE } from './design-code';
import type { DrawnDesign } from './explorer-design';
import { DesignDataProvider } from './kit/DesignData';
import { useOrigin } from './kit/origin';
import { OverviewRows } from './kit/OverviewRows';
import { Peek } from './kit/Peek';
import { useStage } from './kit/useStage';

const DESIGNS = {
  daybook: dynamic(DESIGN_CODE.daybook, { ssr: false }),
  columns: dynamic(DESIGN_CODE.columns, { ssr: false }),
  index: dynamic(DESIGN_CODE.index, { ssr: false }),
  lightbox: dynamic(DESIGN_CODE.lightbox, { ssr: false }),
} as const;

export function DesignSurface({ design }: { design: DrawnDesign }) {
  useStage(design);
  const { lens, lensResult, selected, mobileNavOpen, setMobileNavOpen } = useExplorer();
  const Design = DESIGNS[design];
  // Another origin is another list: it starts at its top.
  const origin = useOrigin();
  const listed = useRef(origin);
  useEffect(() => {
    if (listed.current === origin) return;
    listed.current = origin;
    window.scrollTo(0, 0);
  }, [origin]);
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
        {/* Columns has a menu of its own, and draws its own drawer. */}
        {mobileNavOpen && design !== 'columns' ? (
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
