'use client';

import { FolderSolidIcon } from '@/components/primitives/explorer-icons';
import { useDesignFolder } from '../kit/folder-entry';
import type { DesignList, ListedFolder } from '../kit/useDesignList';

/** The folders of the place, in one wrapping line over its documents. */
export function IndexFolders({ list }: { list: DesignList }) {
  if (list.folders.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-x-1 gap-y-1 pb-2">
      {list.folders.map((folder) => (
        <FolderLink key={folder.id} folder={folder} />
      ))}
    </ul>
  );
}

function FolderLink({ folder }: { folder: ListedFolder }) {
  const { root, isDragOver, rename, marks, menuButton, menu } = useDesignFolder(folder);
  return (
    <li
      {...root}
      className={`group flex min-h-field items-center gap-1 rounded-control pl-2 first:-ml-2 pr-1 hover:bg-slate-100 dark:hover:bg-slate-800 ${isDragOver ? 'ring-2 ring-brand-500' : ''}`}
    >
      {rename ?? (
        <button
          type="button"
          onClick={folder.open}
          className="flex items-center gap-2 rounded-control text-body focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
        >
          <span aria-hidden className="text-slate-500 dark:text-slate-400 [&_svg]:size-icon-row">
            <FolderSolidIcon />
          </span>
          {folder.name}
          <span className="text-supporting tabular-nums text-slate-600 dark:text-slate-300">
            {folder.count}
          </span>
        </button>
      )}
      {marks}
      <span className="w-6">{menuButton}</span>
      {menu}
    </li>
  );
}
