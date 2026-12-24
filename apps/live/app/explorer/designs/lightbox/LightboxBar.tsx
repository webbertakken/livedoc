'use client';

// The Lightbox's one toolbar: where you are (which opens every place), whose documents, the search, the size.
import { useRef, useState } from 'react';
import { Brand, ChevronDownIcon, Tooltip, useClickOutside } from '@livedoc/ui';
import { ImageIcon } from '@/components/primitives/explorer-icons';
import { useExplorer } from '../../ExplorerContext';
import { NewDocumentButton } from '../../new-document/NewDocumentButton';
import { ExplorerSidebar } from '../../sidebar/ExplorerSidebar';
import type { PaneModel } from '../../usePaneModel';
import { BarAccount } from '../kit/BarAccount';
import { BarSearch } from '../kit/BarSearch';
import { DesignMenu } from '../kit/DesignMenu';
import { FilterChips, FilterToggle, useFilters } from '../kit/Filters';
import { OriginSwitch } from '../kit/OriginSwitch';
import { OverviewRows } from '../kit/OverviewRows';
import type { DesignList } from '../kit/useDesignList';
import { TeamPageLink } from '../kit/TeamPageLink';
import { usePlaceCrumbs } from '../kit/usePlaceCrumbs';
import { WALL_STEPS } from './wall';

const ORIGIN_LOOK = {
  host: 'h-field gap-0.5 rounded-control bg-slate-200 p-0.5 dark:bg-slate-950',
  choice: 'h-full rounded-control px-2.5',
  chosen: 'text-slate-900 dark:text-slate-50',
  mark: 'rounded-control bg-white shadow-sm dark:bg-slate-700',
  count: 'text-supporting text-slate-600 dark:text-slate-300',
} as const;

export function LightboxBar({
  list,
  pane,
  step,
  setStep,
}: {
  list: DesignList;
  pane: PaneModel;
  step: number;
  setStep: (step: number) => void;
}) {
  const { selected, createFolder } = useExplorer();
  const filters = useFilters();
  return (
    <header className="z-[var(--z-chrome)] border-b border-slate-200 bg-slate-100 px-4 max-md:relative sm:px-6 md:sticky md:top-0 dark:border-slate-700 dark:bg-slate-900">
      <div className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-2 py-2">
        {/* On a phone the mark alone: the line also holds the place, New and the account. */}
        <span className="flex max-md:[&_a>span:last-child]:sr-only">
          <Brand href="/" size="md" />
        </span>
        <PlaceMenu list={list} />
        {list.lists ? <TeamPageLink /> : null}
        {list.lists ? (
          <div className="flex min-w-0 items-center gap-1 overflow-x-auto max-xl:order-last max-md:order-4 max-md:w-full xl:mx-auto">
            <OriginSwitch origin={list.origin} counts={list.counts} look={ORIGIN_LOOK} />
            <FilterToggle open={filters.open} onToggle={filters.toggle} />
          </div>
        ) : null}
        {list.lists ? <WallSlider step={step} setStep={setStep} /> : null}
        <div
          className={`w-56 max-md:order-2 max-md:w-auto max-md:grow max-md:basis-1/2 ${list.lists ? 'max-xl:order-last max-xl:ml-auto' : 'ml-auto'}`}
        >
          <BarSearch />
        </div>
        <div className="flex items-center gap-1 max-xl:ml-auto max-md:order-1 max-md:w-[calc(100%-13rem)] max-md:justify-end">
          {pane.newDocumentPlace ? (
            <NewDocumentButton
              place={pane.newDocumentPlace}
              onCreateFolder={
                pane.offers.newFolder
                  ? () => void createFolder(selected.kind === 'folder' ? selected.id : null)
                  : undefined
              }
              folderLabel={selected.kind === 'folder' ? 'New Subfolder' : 'New Folder'}
            />
          ) : null}
          <DesignMenu pane={pane} />
          <BarAccount />
        </div>
      </div>
      {list.lists ? <FilterChips open={filters.open} /> : null}
    </header>
  );
}

/** Where the wall is, and the way anywhere else. */
function PlaceMenu({ list }: { list: DesignList }) {
  const { title, crumbs } = usePlaceCrumbs(list);
  const pathKey = `${crumbs.map((c) => c.name).join('/')}/${title}`;
  const [openAt, setOpenAt] = useState<string | null>(null);
  // Picking a place changes where this is, which closes it.
  const open = openAt === pathKey;
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const close = () => setOpenAt(null);
  useClickOutside(box, close, open);
  return (
    <div
      ref={box}
      className="relative flex min-w-0 items-center"
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !open) return;
        e.stopPropagation();
        close();
        button.current?.focus();
      }}
    >
      {crumbs.map((crumb) => (
        <span key={crumb.name} className="flex min-w-0 items-center text-body max-md:hidden">
          <button
            type="button"
            onClick={crumb.open}
            className="truncate rounded-control text-slate-600 underline-offset-2 hover:text-slate-900 hover:underline focus-visible:outline-2 focus-visible:outline-brand-500 dark:text-slate-300 dark:hover:text-slate-50"
          >
            {crumb.name}
          </button>
          <span aria-hidden className="px-1.5 text-slate-400">
            /
          </span>
        </span>
      ))}
      <button
        ref={button}
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpenAt(open ? null : pathKey)}
        className="-ml-2 flex min-h-field min-w-0 items-center gap-2 rounded-control px-2 hover:bg-slate-200 focus-visible:outline-2 focus-visible:outline-brand-500 aria-expanded:bg-slate-200 dark:hover:bg-slate-800 dark:aria-expanded:bg-slate-800"
      >
        <h1 className="truncate text-panel-title">{title}</h1>
        <ChevronDownIcon size={12} />
      </button>
      {open ? (
        <div className="absolute left-0 top-full z-[var(--z-popover)] mt-1 max-h-[calc(100dvh-6rem)] w-72 animate-fade-in overflow-y-auto rounded-surface border border-slate-200 bg-white p-3 shadow-xl dark:border-slate-700 dark:bg-slate-800">
          <ExplorerSidebar overview={<OverviewRows />} />
        </div>
      ) : null}
    </div>
  );
}

function WallSlider({ step, setStep }: { step: number; setStep: (step: number) => void }) {
  const end = 'shrink-0 text-slate-600 dark:text-slate-300';
  return (
    <Tooltip label="Picture size">
      <label className="flex items-center gap-2 max-md:order-3">
        <span aria-hidden className={end}>
          <ImageIcon size={11} />
        </span>
        <input
          type="range"
          aria-label="Picture size"
          min={0}
          max={WALL_STEPS.length - 1}
          step={1}
          value={step}
          onChange={(e) => setStep(Number(e.target.value))}
          className="lightbox-zoom w-24 rounded-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
        />
        <span aria-hidden className={end}>
          <ImageIcon size={17} />
        </span>
      </label>
    </Tooltip>
  );
}
