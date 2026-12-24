'use client';

// More, a drawn design's one menu for what is not finding a document (docs/specs/013-workspace/explorer-designs.md
// "Choosing one"): Search, Settings, the appearance, Help, the source, and the design itself.
import { useState } from 'react';
import { BugIcon, EllipsisIcon, REPO_URL, Tooltip, useAppearance } from '@livedoc/ui';
import { useOpenBugReport } from '@/components/bug-report/BugReportProvider';
import { GithubIcon, SearchGlyph, SettingsIcon } from '@/components/chrome/tab-bar-icons';
import {
  DownloadIcon,
  PaletteIcon,
  ShapesIcon,
  TeamIcon,
  TimelineIcon,
} from '@/components/primitives/explorer-icons';
import { HelpMarkIcon } from '@/components/primitives/HelpArticleLink';
import {
  MenuAccordionSection,
  MenuActionRow,
  MenuGroupSeparator,
  PortalMenu,
} from '@/components/primitives/PortalMenu';
import { helpArticleHref } from '@/lib/help-articles';
import { assignAppLocation } from '@/lib/app-location';
import { useExplorer } from '../../ExplorerContext';
import type { PaneModel } from '../../usePaneModel';
import {
  DESIGN_LABELS,
  EXPLORER_DESIGNS,
  pickExplorerDesign,
  useExplorerDesign,
} from '../explorer-design';

export const BAR_BUTTON =
  'inline-flex size-field shrink-0 items-center justify-center rounded-control text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-brand-500 aria-expanded:bg-slate-200/70 pointer-coarse:size-11 dark:text-slate-300 dark:hover:bg-slate-700/70 dark:hover:text-slate-50 dark:aria-expanded:bg-slate-700/70';

export function DesignMenu({ pane }: { pane: PaneModel }) {
  const { selected, setSearchOpen, setSettingsOpen, go, teamsEnabled, setTeamModalOpen } =
    useExplorer();
  const openBugReport = useOpenBugReport();
  const { setting, cycle } = useAppearance();
  const design = useExplorerDesign();
  // In state, so the menu anchors to the button on the render that opens it.
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  // One section open at a time, none to begin with.
  const [section, setSection] = useState<string | null>(null);
  const close = () => setOpen(false);
  const run = (act: () => void) => () => {
    close();
    act();
  };
  return (
    <>
      <Tooltip label="More">
        <button
          ref={setAnchor}
          type="button"
          aria-label="More"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className={BAR_BUTTON}
        >
          <EllipsisIcon size={18} />
        </button>
      </Tooltip>
      {open ? (
        <PortalMenu anchor={anchor} placement="below" onClose={close} label="More">
          <MenuActionRow
            icon={<SearchGlyph />}
            label="Search Everything"
            onClick={run(() => setSearchOpen(true))}
          />
          <MenuActionRow
            icon={<TimelineIcon />}
            label="Timeline"
            onClick={run(() => go({ kind: 'timeline' }))}
          />
          {teamsEnabled ? (
            <MenuActionRow
              icon={<TeamIcon />}
              label="New Team"
              onClick={run(() => setTeamModalOpen(true))}
            />
          ) : null}
          <MenuActionRow
            icon={<SettingsIcon />}
            label="Settings"
            onClick={run(() => setSettingsOpen(true))}
          />
          <MenuActionRow
            icon={<PaletteIcon />}
            label={`Appearance: ${setting[0]!.toUpperCase()}${setting.slice(1)}`}
            onClick={cycle}
          />
          <MenuGroupSeparator />
          {pane.offers.importFrom || selected.kind === 'home' ? (
            <MenuAccordionSection
              title="Import From"
              icon={<DownloadIcon />}
              open={section === 'import'}
              onToggle={() => setSection((s) => (s === 'import' ? null : 'import'))}
            >
              {pane.imports.sources.map((source) => (
                <MenuActionRow
                  key={source.id}
                  icon={source.icon}
                  label={source.name}
                  onClick={run(() => pane.imports.open(source.id))}
                />
              ))}
            </MenuAccordionSection>
          ) : null}
          <MenuAccordionSection
            title="Design"
            icon={<ShapesIcon />}
            open={section === 'design'}
            onToggle={() => setSection((s) => (s === 'design' ? null : 'design'))}
          >
            {EXPLORER_DESIGNS.map((choice) => (
              <MenuActionRow
                key={choice}
                icon={null}
                label={DESIGN_LABELS[choice]}
                checked={choice === design}
                onClick={run(() => pickExplorerDesign(choice))}
              />
            ))}
          </MenuAccordionSection>
          <MenuGroupSeparator />
          <MenuActionRow
            icon={<HelpMarkIcon />}
            label="Help"
            onClick={run(() => assignAppLocation(helpArticleHref('folders')))}
          />
          <MenuActionRow
            icon={<BugIcon />}
            label="Report a Bug"
            onClick={run(() => openBugReport({ trigger: anchor }))}
          />
          <MenuActionRow
            icon={<GithubIcon />}
            label="GitHub"
            onClick={run(() => window.open(REPO_URL, '_blank', 'noopener,noreferrer'))}
          />
        </PortalMenu>
      ) : null}
    </>
  );
}
