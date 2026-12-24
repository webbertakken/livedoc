'use client';

// Daybook (docs/specs/013-workspace/explorer-designs.md "Daybook"): one stream of days, found by when.
import './daybook.css';
import { useMemo } from 'react';
import { useExplorer } from '../../ExplorerContext';
import { FileDropZone } from '../../file-drop/FileDropZone';
import { AreaErrorBoundary } from '@/components/primitives/AreaErrorBoundary';
import { PaneHistoryDialog } from '../../PaneSections';
import { usePaneModel } from '../../usePaneModel';
import { DropShelf } from '../kit/DropShelf';
import { SectionPage } from '../kit/SectionPage';
import { SelectionDock } from '../kit/SelectionDock';
import { useDesignList } from '../kit/useDesignList';
import { useScrollPlaces } from '../kit/useScrollPlaces';
import { DaybookBar, DaybookTabs } from './DaybookBar';
import { DaybookStream } from './DaybookStream';

export function Daybook() {
  const { selected, loading } = useExplorer();
  const list = useDesignList();
  const place = useMemo(
    () =>
      selected.kind === 'team'
        ? { teamId: selected.id, ...(list.teamFolderId ? { folderId: list.teamFolderId } : {}) }
        : selected.kind === 'home'
          ? {}
          : undefined,
    [selected, list.teamFolderId],
  );
  const pane = usePaneModel({ documents: list.documents, ...(place ? { place } : {}) });
  const placeKey = `${selected.kind}:${'id' in selected ? (selected.id ?? '') : ''}:${list.teamFolderId ?? ''}`;
  useScrollPlaces(placeKey, !loading);
  return (
    <div className="daybook min-h-dvh bg-slate-50 pb-24 text-slate-900 dark:bg-slate-900 dark:text-slate-50">
      {pane.imports.dialogs}
      {pane.tagsPage.dialog}
      <DaybookBar pane={pane} />
      <main className="relative mx-auto max-w-[80rem] px-4 pt-8 sm:px-8" data-explorer-pane="">
        <AreaErrorBoundary area="ExplorerPane" fallback="panel" resetKey={placeKey}>
          {list.lists ? (
            <DaybookStream key={placeKey} list={list} pane={pane} />
          ) : (
            <div className="lg:pl-[calc(var(--daybook-margin)+2rem)]">
              <SectionPage pane={pane} />
            </div>
          )}
        </AreaErrorBoundary>
        <FileDropZone />
      </main>
      <DaybookTabs />
      <SelectionDock pane={pane} />
      <DropShelf />
      <PaneHistoryDialog pane={pane} />
    </div>
  );
}
