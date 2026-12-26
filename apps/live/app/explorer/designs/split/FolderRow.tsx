'use client';

// A folder in Split's list (docs/specs/013-workspace/explorer-designs.md "Split"): its name, how much it holds and its
// latest change, on the edges the documents under it keep. It opens in the list's place.
import { FolderSolidIcon } from '@/components/primitives/explorer-icons';
import { useDesignFolder } from '../kit/folder-entry';
import { rem } from '../kit/text-size';
import { touchedLabel } from '../kit/time-groups';
import type { ListedFolder } from '../kit/useDesignList';
import { QUIET_ON_HOVER, QUIET_TEXT, ROW_FOCUS } from './DocumentRow';

export function FolderRow({
  folder,
  height,
  now,
  onOpen,
}: {
  folder: ListedFolder;
  height: number;
  now: number;
  onOpen: () => void;
}) {
  const { root, isDragOver, rename, marks, menuButton, menu } = useDesignFolder(folder);
  const latest = folder.latest[0]?.savedAt;
  return (
    <li
      {...root}
      data-list-row=""
      data-folder={folder.id}
      data-name={folder.name}
      style={{ height: rem(height) }}
      className={`group relative flex items-center gap-3 rounded-control px-2 hover:bg-slate-100 dark:hover:bg-slate-800 ${ROW_FOCUS} ${
        isDragOver ? 'ring-2 ring-brand-500' : ''
      }`}
    >
      <span
        aria-hidden
        className="flex w-9 shrink-0 justify-center text-brand-700 dark:text-brand-400 [&_svg]:size-icon-title"
      >
        <FolderSolidIcon />
      </span>
      {rename ?? (
        <button
          type="button"
          data-row-focus=""
          onClick={onOpen}
          // The whole row is its target, to the right edge; the marks, for their tooltips, and the menu stand above it.
          className="flex h-full min-w-0 flex-1 cursor-default items-center gap-2 text-left text-body text-slate-900 outline-none before:absolute before:inset-0 dark:text-slate-50"
        >
          <span className="truncate">{folder.name}</span>
          <span className="shrink-0 text-supporting tabular-nums text-slate-600 dark:text-slate-400">
            {folder.count}
            <span className="sr-only">{folder.count === 1 ? ' item' : ' items'}</span>
          </span>
          <span className="relative flex items-center gap-2">{marks}</span>
        </button>
      )}
      <span className="absolute right-1.5 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 has-aria-expanded:opacity-100 pointer-coarse:relative pointer-coarse:right-0 pointer-coarse:opacity-100">
        {menuButton}
      </span>
      {latest ? (
        <time
          dateTime={new Date(latest).toISOString()}
          className={`${QUIET_ON_HOVER} ${QUIET_TEXT}`}
        >
          {touchedLabel(latest, now)}
        </time>
      ) : null}
      {menu}
    </li>
  );
}
