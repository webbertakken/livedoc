'use client';

// One folder's column (docs/specs/013-workspace/explorer-designs.md "Columns"): its folders, then its documents,
// newest first; the row opened or shown wears the mark that glides between rows.
import { useMemo, useRef } from 'react';
import { ChevronRightIcon } from '@livedoc/ui';
import { FolderSolidIcon } from '@/components/primitives/explorer-icons';
import { useRelativeNow } from '@/lib/relative-time';
import { documentEntryPropsFor } from '../../explorer-view-props';
import type { PaneModel } from '../../usePaneModel';
import { useExplorerDropTarget } from '../../useExplorerDropTarget';
import { useExplorer } from '../../ExplorerContext';
import { useDesignFolder } from '../kit/folder-entry';
import { blocksOf, LazyBlock } from '../kit/LazyGroups';
import type { ListedFolder } from '../kit/useDesignList';
import { useGlide } from '../kit/useGlide';
import { useActiveDocument } from './active';
import { ColumnBack } from './Columns';
import { COLUMN_ROW_PX, ColumnRow } from './ColumnRow';
import type { FolderColumn } from './useColumns';

const FIRST_ROWS = 40;
export const COLUMN_MARK =
  'pointer-events-none absolute left-0 top-0 -z-10 rounded-control bg-brand-100 opacity-0 motion-safe:transition-[transform,opacity] motion-safe:duration-micro motion-safe:ease-out dark:bg-brand-500/30';

export function FolderColumnView({
  column,
  pane,
  last,
}: {
  column: FolderColumn;
  pane: PaneModel;
  last: boolean;
}) {
  const { selected, loading } = useExplorer();
  const now = useRelativeNow();
  const scroller = useRef<HTMLDivElement>(null);
  const active = useActiveDocument();
  const glide = useGlide(
    scroller,
    '[data-current="true"]',
    `${active} ${column.openFolderId} ${column.documents.length} ${column.folders.length}`,
  );
  const blocks = useMemo(() => blocksOf(column.key, column.documents), [column]);
  const teamId = selected.kind === 'team' ? selected.id : null;
  const own = column.key === 'root' || column.key === teamId ? null : column.key;
  const drop = useExplorerDropTarget({ teamId, folderId: own });
  const count = column.folders.length + column.documents.length;
  let row = column.folders.length;
  return (
    <section
      data-column=""
      aria-label={column.title}
      {...drop.handlers}
      className={`columns-column flex min-h-0 w-64 shrink-0 flex-col border-r border-slate-200 max-md:w-full dark:border-slate-700 ${
        last ? '' : 'max-lg:hidden'
      } ${drop.isDragOver ? 'bg-brand-50 dark:bg-brand-500/10' : ''}`}
    >
      {last ? <ColumnBack list={{ teamFolderId: teamId ? own : null, narrowed: false }} /> : null}
      <h2 className="flex h-9 shrink-0 items-center gap-2 px-4 text-supporting text-slate-600 dark:text-slate-400">
        <span className="truncate">{column.title}</span>
        <span className="tabular-nums">{count}</span>
      </h2>
      <div ref={scroller} className="relative isolate min-h-0 flex-1 overflow-y-auto px-2 pb-6">
        <span ref={glide} aria-hidden className={COLUMN_MARK} />
        {loading ? <ColumnSkeleton /> : null}
        {!loading && count === 0 ? (
          <p className="px-2 py-1 text-body text-slate-600 dark:text-slate-400">
            Nothing here yet.
          </p>
        ) : null}
        <ul>
          {column.folders.map((folder) => (
            <FolderRow key={folder.id} folder={folder} onPath={folder.id === column.openFolderId} />
          ))}
        </ul>
        {blocks.map((block) => {
          const start = row;
          row += block.items.length;
          return (
            <LazyBlock
              key={block.key}
              root={scroller}
              height={block.items.length * COLUMN_ROW_PX}
              eager={start < FIRST_ROWS}
            >
              {() => (
                <ul>
                  {block.items.map((doc) => (
                    <ColumnRow
                      key={doc.id}
                      entry={documentEntryPropsFor(pane.documentViewProps, doc)}
                      now={now}
                      several={pane.selection.size > 1}
                      {...(last ? {} : { onSelect: column.open })}
                    />
                  ))}
                </ul>
              )}
            </LazyBlock>
          );
        })}
      </div>
    </section>
  );
}

function FolderRow({ folder, onPath }: { folder: ListedFolder; onPath: boolean }) {
  const { root, isDragOver, rename, menuButton, menu } = useDesignFolder(folder);
  return (
    <li
      {...root}
      data-column-row=""
      data-folder=""
      data-name={folder.name}
      data-on-path={onPath}
      data-current={onPath}
      style={{ height: COLUMN_ROW_PX }}
      className={`group relative flex items-center gap-2.5 rounded-control px-2 ${
        onPath ? '' : 'hover:bg-slate-100 dark:hover:bg-slate-800'
      } ${isDragOver ? 'ring-2 ring-brand-500' : ''}`}
    >
      <span
        aria-hidden
        className="flex w-8 shrink-0 justify-center text-brand-700 dark:text-brand-400 [&_svg]:size-4"
      >
        <FolderSolidIcon open={onPath} />
      </span>
      {rename ?? (
        <button
          type="button"
          data-row-focus=""
          aria-expanded={onPath}
          onClick={folder.open}
          className={`flex h-full min-w-0 flex-1 cursor-default items-center gap-2 text-left text-body outline-none ${
            onPath ? 'text-brand-800 dark:text-brand-50' : 'text-slate-900 dark:text-slate-50'
          }`}
        >
          <span className="truncate">{folder.name}</span>
          <span className="ml-auto text-supporting tabular-nums text-slate-600 group-hover:invisible dark:text-slate-400">
            {folder.count}
          </span>
        </button>
      )}
      <span className="absolute right-6 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 has-aria-expanded:opacity-100">
        {menuButton}
      </span>
      <span aria-hidden className="shrink-0 text-slate-400">
        <ChevronRightIcon size={12} />
      </span>
      {menu}
    </li>
  );
}

export function ColumnSkeleton({ height = COLUMN_ROW_PX }: { height?: number }) {
  return (
    <div aria-hidden>
      {Array.from({ length: 9 }, (_, i) => (
        <span key={i} className="flex items-center gap-2.5 px-2" style={{ height }}>
          <span className="h-5 w-8 rounded-sm bg-slate-200 motion-safe:animate-pulse dark:bg-slate-800" />
          <span
            className="h-3 rounded-full bg-slate-200 motion-safe:animate-pulse dark:bg-slate-800"
            style={{ width: `${35 + ((i * 23) % 40)}%` }}
          />
        </span>
      ))}
    </div>
  );
}
