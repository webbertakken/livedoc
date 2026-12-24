'use client';

// Daybook's places: a line of words in the top bar, and on a phone a bar along the bottom edge.
import { useRef, useState, type ReactNode } from 'react';
import { Brand, ChevronDownIcon, CountBadge } from '@livedoc/ui';
import {
  FolderOutlineIcon,
  HomeIcon,
  InboxIcon,
  LibraryIcon,
  ShareIcon,
  TagIcon,
  TrashIcon,
} from '@/components/primitives/explorer-icons';
import { MenuActionRow, MenuGroupSeparator, PortalMenu } from '@/components/primitives/PortalMenu';
import { useExplorer } from '../../ExplorerContext';
import { NewDocumentButton } from '../../new-document/NewDocumentButton';
import { inboxBadge } from '../../sidebar/inbox-badge';
import { LIBRARY_PAGES } from '../../sidebar/library-pages';
import type { PaneModel } from '../../usePaneModel';
import type { SelectedNode } from '../../views';
import { BarAccount } from '../kit/BarAccount';
import { BarSearch } from '../kit/BarSearch';
import { DesignMenu } from '../kit/DesignMenu';
import { useGlide } from '../kit/useGlide';

const LIBRARY_KINDS = new Set<SelectedNode['kind']>([
  'tags',
  'gallery',
  'themes',
  'shape-libraries',
  'trash',
  'offline',
]);
const FOLDER_KINDS = new Set<SelectedNode['kind']>(['all', 'folder', 'team', 'invites']);

type Tab = {
  id: string;
  label: string;
  icon: ReactNode;
  current: boolean;
  count?: number;
  to: SelectedNode;
};

function useTabs(): Tab[] {
  const { selected, activity } = useExplorer();
  const inbox = inboxBadge(activity);
  return [
    {
      id: 'daybook',
      label: 'Daybook',
      icon: <HomeIcon />,
      current: ['home', 'recent', 'search', 'favourites'].includes(selected.kind),
      to: { kind: 'home' },
    },
    {
      id: 'folders',
      label: 'Folders',
      icon: <FolderOutlineIcon />,
      current: FOLDER_KINDS.has(selected.kind),
      to: { kind: 'all' },
    },
    {
      id: 'shared',
      label: 'Shared',
      icon: <ShareIcon />,
      current: selected.kind === 'shared',
      to: { kind: 'shared' },
    },
    {
      id: 'inbox',
      label: 'Inbox',
      icon: <InboxIcon />,
      current: selected.kind === 'inbox',
      ...(inbox ? { count: inbox } : {}),
      to: { kind: 'inbox' },
    },
  ];
}

export function DaybookBar({ pane }: { pane: PaneModel }) {
  const { selected, go, createFolder } = useExplorer();
  const tabs = useTabs();
  const nav = useRef<HTMLElement>(null);
  const at = tabs.find((t) => t.current)?.id ?? (LIBRARY_KINDS.has(selected.kind) ? 'library' : '');
  const glide = useGlide(nav, '[aria-current="page"]', at);
  return (
    <header className="sticky top-0 z-[var(--z-chrome)] border-b border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-900">
      <div className="mx-auto flex h-14 max-w-[80rem] items-center gap-3 px-4 sm:px-6">
        <Brand href="/" size="md" />
        <nav
          ref={nav}
          aria-label="Explorer"
          className="relative ml-3 hidden h-full items-stretch md:flex"
        >
          <span
            ref={glide}
            aria-hidden
            className="pointer-events-none absolute left-0 top-0 border-b-2 border-brand-700 opacity-0 motion-safe:transition-[transform,width] motion-safe:duration-short motion-safe:ease-out dark:border-brand-400"
          />
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              aria-current={tab.current ? 'page' : undefined}
              onClick={() => go(tab.to)}
              className={`${TAB} ${tab.current ? TAB_CURRENT : TAB_RESTING}`}
            >
              {tab.label}
              {tab.count ? <CountBadge count={tab.count} tone="brand" /> : null}
            </button>
          ))}
          <LibraryTab current={LIBRARY_KINDS.has(selected.kind)} />
        </nav>
        <div className="ml-auto hidden w-64 lg:block xl:w-80">
          <BarSearch />
        </div>
        <div className="ml-auto flex items-center gap-1 lg:ml-0">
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
      {/* Below a desktop the field has a line of its own, so the bar never squeezes it. */}
      <div className="px-4 pb-2 sm:px-6 lg:hidden">
        <BarSearch />
      </div>
    </header>
  );
}

const TAB =
  'inline-flex items-center gap-2 whitespace-nowrap px-3 text-body transition-colors focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-brand-500';
const TAB_CURRENT = 'font-medium text-slate-900 dark:text-slate-50';
const TAB_RESTING =
  'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-50';

/** Library, This Browser and the Trash: what is looked up now and then, one press away. */
function LibraryTab({ current }: { current: boolean }) {
  const { go, offlineDocuments } = useExplorer();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  const show = (node: SelectedNode) => () => {
    setOpen(false);
    go(node);
  };
  return (
    <>
      <button
        ref={setAnchor}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-current={current ? 'page' : undefined}
        onClick={() => setOpen((o) => !o)}
        className={`${TAB} ${current ? TAB_CURRENT : TAB_RESTING}`}
      >
        Library
        <ChevronDownIcon size={10} />
      </button>
      {open ? (
        <PortalMenu
          anchor={anchor}
          placement="below"
          onClose={() => setOpen(false)}
          label="Library"
        >
          <MenuActionRow icon={<TagIcon />} label="Tags" onClick={show({ kind: 'tags' })} />
          {LIBRARY_PAGES.map(({ kind, label, Icon }) => (
            <MenuActionRow key={kind} icon={<Icon />} label={label} onClick={show({ kind })} />
          ))}
          <MenuGroupSeparator />
          {offlineDocuments.length > 0 ? (
            <MenuActionRow
              icon={<LibraryIcon />}
              label="This Browser"
              onClick={show({ kind: 'offline' })}
            />
          ) : null}
          <MenuActionRow icon={<TrashIcon />} label="Trash" onClick={show({ kind: 'trash' })} />
        </PortalMenu>
      ) : null}
    </>
  );
}

/** A phone's places, along the bottom edge where a thumb is. */
export function DaybookTabs() {
  const { go, setMobileNavOpen } = useExplorer();
  const tabs = useTabs();
  return (
    <nav
      aria-label="Explorer"
      data-toast-floor=""
      className="fixed inset-x-0 bottom-0 z-[var(--z-chrome)] flex border-t border-slate-200 bg-slate-50 pb-[env(safe-area-inset-bottom)] md:hidden dark:border-slate-700 dark:bg-slate-900"
    >
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          aria-current={tab.current ? 'page' : undefined}
          onClick={() => go(tab.to)}
          className={`${PHONE_TAB} ${tab.current ? 'text-brand-700 dark:text-brand-300' : 'text-slate-600 dark:text-slate-300'}`}
        >
          <span className="relative [&_svg]:size-icon-title">
            {tab.icon}
            {tab.count ? (
              <CountBadge count={tab.count} tone="brand" className="absolute -right-3 -top-2" />
            ) : null}
          </span>
          {tab.label}
        </button>
      ))}
      <button
        type="button"
        onClick={() => setMobileNavOpen(true)}
        className={`${PHONE_TAB} text-slate-600 dark:text-slate-300`}
      >
        <span className="[&_svg]:size-icon-title">
          <LibraryIcon />
        </span>
        Places
      </button>
    </nav>
  );
}

const PHONE_TAB =
  'flex min-h-14 flex-1 flex-col items-center justify-center gap-1 text-supporting focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-500';
