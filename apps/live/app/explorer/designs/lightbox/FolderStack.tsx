'use client';

// A folder on the wall: a stack of its latest pictures, fanned under the pointer, taking what is dropped on it.
import { FolderOutlineIcon, FolderSolidIcon } from '@/components/primitives/explorer-icons';
import { DocumentPicture } from '../kit/entry';
import { useDesignFolder } from '../kit/folder-entry';
import type { ListedFolder } from '../kit/useDesignList';
import { EdgeLine, type Edge } from './Print';
import type { WallGrid } from './wall';

export function FolderStack({
  folder,
  grid,
  ownerId,
  edge,
}: {
  folder: ListedFolder;
  grid: WallGrid;
  ownerId: string | null;
  edge: Edge | null;
}) {
  const { root, isDragOver, rename, marks, menuButton, menu } = useDesignFolder(folder);
  // The latest on top, so it is drawn last.
  const prints = [...folder.latest].reverse();
  return (
    <li {...root} className="lightbox-stack group relative min-w-0">
      <EdgeLine edge={edge} height={grid.edge} />
      <button
        type="button"
        aria-label={`${folder.name}, ${folder.count}`}
        onClick={folder.open}
        style={{ height: grid.picture }}
        className={`relative block w-full rounded-control focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-500 ${
          isDragOver ? 'outline-2 outline-offset-4 outline-brand-500' : ''
        }`}
      >
        {prints.length > 0 ? (
          prints.map((doc) => (
            <span key={doc.id} className="lightbox-print absolute inset-[6%] block">
              <DocumentPicture
                document={doc}
                ownerId={ownerId}
                className="block h-full w-full overflow-hidden rounded-control border border-slate-300 bg-white shadow-sm dark:border-slate-600 dark:bg-slate-950"
              />
            </span>
          ))
        ) : (
          <span
            aria-hidden
            className="absolute inset-[6%] flex items-center justify-center rounded-control border border-dashed border-slate-400 text-slate-500 dark:border-slate-500 dark:text-slate-400 [&_svg]:size-chip"
          >
            <FolderOutlineIcon />
          </span>
        )}
      </button>
      <span
        className={`flex min-w-0 items-center gap-2 text-body ${grid.captions ? '' : 'text-supporting'}`}
        style={{ height: grid.caption }}
      >
        <span aria-hidden className="shrink-0 text-slate-500 dark:text-slate-400">
          <FolderSolidIcon />
        </span>
        {rename ?? <span className="min-w-0 flex-1 truncate">{folder.name}</span>}
        <span className="text-supporting tabular-nums text-slate-600 dark:text-slate-300">
          {folder.count}
        </span>
        {marks}
        {menuButton}
      </span>
      {menu}
    </li>
  );
}
