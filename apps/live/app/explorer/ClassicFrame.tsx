'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { Brand, ProductNavLinks } from '@livedoc/ui';
import { AccountControls } from '@/components/chrome/AccountControls';
import { ChromeControls } from '@/components/chrome/ChromeControls';
import { WorkbenchOpenLink } from '@/components/chrome/WorkbenchChrome';
import { AreaErrorBoundary } from '@/components/primitives/AreaErrorBoundary';
import { DesignButton } from './designs/DesignChoices';
import { useExplorer } from './ExplorerContext';
import { explorerSurfaceFlags, useExplorerSurface } from './explorer-surface';
import { FileDropZone } from './file-drop/FileDropZone';
import { UploadListSlot } from './file-drop/UploadListSlot';
import { LensField } from './lens/LensField';
import { LensAnnouncer } from './lens/LensStates';
import { explorerPathFor } from './routes';
import { SectionsDrawer } from './SectionsDrawer';
import { ExplorerSidebar } from './sidebar/ExplorerSidebar';

// Sidebar width. Wide enough for ~3 levels of indented folder names,
// narrow enough that the list view keeps its breathing room.
const SIDEBAR_WIDTH = 256;

// The Classic design's frame (docs/specs/013-workspace/explorer-structure.md): header, desktop sidebar, mobile drawer
// and bottom bar around whichever /explorer/<section> route page is active.
export function ClassicFrame({ children }: { children: ReactNode }) {
  const {
    mobileNavOpen,
    setMobileNavOpen,
    setSearchOpen,
    setSettingsOpen,
    openSettingsOn,
    lens,
    lensResult,
    selected,
  } = useExplorer();
  const surface = explorerSurfaceFlags(useExplorerSurface());
  // Navigating to another section clears a crashed pane's notice.
  const pathname = usePathname();

  return (
    <div className="relative flex min-h-dvh flex-col bg-slate-50 dark:bg-slate-900">
      {/* pr-0 so the account control (a full-height, left-bordered toolbar
          button) sits flush to the right edge instead of leaving a 16px gap
          after it; pl-4 keeps the brand padded on the left. */}
      {/* The search field (docs/specs/013-workspace/explorer-filters.md "The field") sits left of the
          account; below `sm` it wraps onto its own full-width row, so the header grows rather than
          squeezing the brand. */}
      {/* On a desktop the header is three columns, the field centred between the brand and the account on every
          page; each side grows to its content first, so a narrow desktop never overlaps them. */}
      {surface.appHeader ? (
        <header className="sticky top-0 z-[var(--z-chrome)] flex shrink-0 flex-wrap items-center justify-between gap-x-4 border-y border-slate-200 bg-white/85 pl-4 pr-0 backdrop-blur sm:h-14 sm:flex-nowrap lg:grid lg:grid-cols-[minmax(max-content,1fr)_auto_minmax(max-content,1fr)] dark:border-slate-700 dark:bg-slate-900/85">
          <div className="flex h-14 items-center gap-3 lg:col-start-1">
            <Brand href="/" size="md" assemble />
          </div>
          <div className="order-last w-full pb-2 pr-4 sm:order-none sm:ml-auto sm:w-auto sm:pb-0 sm:pr-0 lg:col-start-2 lg:ml-0">
            <LensField lens={lens} subjects={lensResult.subjects} />
            {/* Counts what the lens left once typing settles; the team library counts its own. */}
            <LensAnnouncer
              input={lens.input}
              shown={lensResult.shown}
              total={lensResult.total}
              muted={lens.view === null || selected.kind === 'team'}
            />
          </div>
          <div className="flex h-14 items-stretch lg:col-start-3 lg:justify-self-end">
            <AccountControls look="header" onOpenAccount={() => openSettingsOn('account')} />
          </div>
        </header>
      ) : (
        // A workspace frame keeps the Explorer's field in a slim bar of its own (WB61): no brand or account.
        <div className="sticky top-0 z-[var(--z-chrome)] flex h-12 shrink-0 items-center border-b border-slate-200 bg-white/85 px-4 backdrop-blur dark:border-slate-700 dark:bg-slate-900/85">
          <div className="w-full sm:mx-auto sm:max-w-md">
            <LensField lens={lens} subjects={lensResult.subjects} />
            <LensAnnouncer
              input={lens.input}
              shown={lensResult.shown}
              total={lensResult.total}
              muted={lens.view === null || selected.kind === 'team'}
            />
          </div>
        </div>
      )}

      <main className="mx-auto flex w-full max-w-7xl flex-1 gap-6 px-4 pb-16 pt-6 sm:px-6">
        {/* ---------- Sidebar tree ---------- */}
        {/* Hidden on mobile: at 375px the 256px sidebar swallows
            the right pane entirely. Users on a phone navigate via
            the right pane (folder rows + the existing header search
            button); the full sidebar tree is desktop chrome. */}
        <aside
          className="hidden shrink-0 self-start sm:block"
          style={{ width: SIDEBAR_WIDTH }}
          aria-label="Sections"
        >
          {/* The tree sits in a card beside the pane (docs/specs/013-workspace/explorer-structure.md "Look"). */}
          <div className="sticky top-20 rounded-surface border border-slate-200 bg-white px-3 py-5 shadow-sm dark:border-slate-700 dark:bg-slate-800">
            <AreaErrorBoundary area="ExplorerSidebar" fallback="panel">
              <ExplorerSidebar />
            </AreaErrorBoundary>
          </div>
        </aside>

        {/* ---------- Mobile section drawer ---------- */}
        {/* The sidebar is hidden below `sm`; this slides the same tree in
            from the left, opened by the hamburger in the pane header. */}
        {mobileNavOpen ? (
          <SectionsDrawer onClose={() => setMobileNavOpen(false)}>
            <AreaErrorBoundary area="ExplorerSidebar" fallback="panel">
              <ExplorerSidebar />
            </AreaErrorBoundary>
          </SectionsDrawer>
        ) : null}

        {/* ---------- Right pane: the active section route ---------- */}
        <section className="relative min-w-0 flex-1" data-explorer-pane="">
          <AreaErrorBoundary area="ExplorerPane" fallback="panel" resetKey={pathname}>
            {children}
          </AreaErrorBoundary>
          <FileDropZone />
        </section>
        <UploadListSlot />
      </main>

      {/* Bottom bar (docs/specs/007-editor/live-app.md): the same strip as the editor's tab bar, minus
          the tabs — the shared right-hand control cluster (search / GitHub /
          settings / dark-mode). Sticky so it stays in view while the dashboard
          scrolls. */}
      <div
        // The toasts stand on it (docs/specs/004-interface-design/toasts.md "Placement").
        data-toast-floor=""
        className="sticky bottom-0 z-[var(--z-chrome)] flex h-12 shrink-0 items-center justify-end gap-2 border-t border-slate-200 bg-white px-3 dark:border-slate-800 dark:bg-slate-900"
      >
        {/* The footer links (docs/specs/013-workspace/explorer-structure.md "Layout"): Home, the Editor, Help and
            Telemetry. Left out in a workspace frame, like GitHub. */}
        {surface.appLinks ? (
          <ProductNavLinks
            current="explorer"
            className="mr-auto min-w-0 overflow-x-auto [scrollbar-width:none]"
          />
        ) : null}
        {surface.appLinks ? <DesignButton /> : null}
        <ChromeControls
          onOpenSearch={() => setSearchOpen(true)}
          onOpenSettings={surface.settings ? () => setSettingsOpen(true) : undefined}
          github={surface.appLinks}
          // Report a Bug sits beside the header's account; a workspace frame has no header, so it keeps it here.
          reportBug={!surface.appHeader}
          appearance={surface.appearance}
        />
        {/* A workspace frame's Open in LiveDoc: this view in a full tab. */}
        {surface.appHeader ? null : (
          <WorkbenchOpenLink
            href={explorerPathFor(selected)}
            labelled
            description="Opens this view in a full tab."
          />
        )}
      </div>
    </div>
  );
}
