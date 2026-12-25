'use client';

// Lightbox (docs/specs/013-workspace/explorer-designs.md "Lightbox"): found by what it looked like. A wall of pictures,
// one slider for their size, one line that names the picture under the pointer.
import './lightbox.css';
import { useMemo, useRef } from 'react';
import { AreaErrorBoundary } from '@/components/primitives/AreaErrorBoundary';
import { useExplorer } from '../../ExplorerContext';
import { FileDropZone } from '../../file-drop/FileDropZone';
import { PaneHistoryDialog } from '../../PaneHistoryDialog';
import { usePaneModel } from '../../usePaneModel';
import { ViewInfo } from '../../ViewInfo';
import { DropShelf } from '../kit/DropShelf';
import { useListState } from '../kit/ListState';
import { SectionPage } from '../kit/LazySectionPage';
import { SelectionDock } from '../kit/SelectionDock';
import { useDesignList } from '../kit/useDesignList';
import { useScrollPlaces } from '../kit/useScrollPlaces';
import { LightboxBar } from './LightboxBar';
import { Readout } from './Readout';
import { useWall } from './useWall';
import { Wall } from './Wall';

export function Lightbox() {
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
  const state = useListState(list, pane.imports.toolbar);
  const placeKey = `${selected.kind}:${'id' in selected ? (selected.id ?? '') : ''}:${list.teamFolderId ?? ''}`;
  const wall = useRef<HTMLDivElement>(null);
  const size = useWall(wall);
  useScrollPlaces(placeKey, !loading);
  return (
    <div className="min-h-dvh bg-slate-100 pb-16 text-slate-900 dark:bg-slate-900 dark:text-slate-50">
      {pane.imports.dialogs}
      {pane.tagsPage.dialog}
      <LightboxBar list={list} pane={pane} step={size.step} setStep={size.setStep} />
      <main data-explorer-pane="" className="relative px-4 sm:px-6">
        {/* Measured whatever is drawn, so the wall knows its room as soon as there is one. */}
        <div ref={wall}>
          <AreaErrorBoundary area="ExplorerPane" fallback="panel" resetKey={placeKey}>
            {!list.lists ? (
              <div className="mx-auto max-w-6xl pt-4">
                <SectionPage pane={pane} />
              </div>
            ) : state ? (
              <div className="mx-auto max-w-4xl pt-10">{state}</div>
            ) : size.grid ? (
              <>
                <ViewInfo selected={selected} />
                <Wall key={placeKey} list={list} pane={pane} grid={size.grid} step={size.step} />
              </>
            ) : null}
          </AreaErrorBoundary>
        </div>
        <FileDropZone />
      </main>
      {list.lists && !state ? (
        <Readout list={list} step={size.step} setStep={size.setStep} />
      ) : null}
      <SelectionDock pane={pane} />
      <DropShelf />
      <PaneHistoryDialog pane={pane} />
    </div>
  );
}
