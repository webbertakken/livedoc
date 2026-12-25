'use client';

// The drop shelf (docs/specs/013-workspace/explorer-designs.md "Selecting, dragging, dropping"): in a design with no
// places on screen, picking a document up raises every place it can go, and the Trash, from the bottom edge.
import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react';
import {
  FolderSolidIcon,
  MyDocumentsIcon,
  TeamIcon,
  TrashIcon,
} from '@/components/primitives/explorer-icons';
import { draggedDocumentIds, explorerDragKind } from '@/components/panels/explorer-drag-mime';
import { track } from '@/lib/telemetry';
import { useExplorer } from '../../ExplorerContext';
import { SIDEBAR_LABELS } from '../../sidebar/sidebar-structure';
import { useExplorerDragging } from '../../useExplorerDragging';
import { useExplorerDropTarget } from '../../useExplorerDropTarget';

const TARGET =
  'flex min-h-prominent min-w-0 max-w-52 items-center gap-2 rounded-control border px-3 text-body transition-colors';
const RESTING =
  'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200';
const OVER = 'border-brand-700 bg-brand-700 text-white dark:border-brand-600 dark:bg-brand-600';

export function DropShelf() {
  const dragging = useExplorerDragging();
  if (dragging !== 'document') return null;
  return <Shelf />;
}

function Shelf() {
  const { folders, teams, breadcrumbOf } = useShelfPlaces();
  useEffect(() => track('Explorer', 'Used', 'DropShelf'), []);
  return (
    <div className="design-shelf fixed inset-x-0 bottom-0 z-[var(--z-popover)] flex justify-center px-4 pb-4">
      <div
        role="group"
        aria-label="Move to"
        className="flex max-h-[40vh] max-w-5xl flex-wrap items-center gap-2 overflow-y-auto rounded-surface border border-slate-200 bg-slate-50 p-3 shadow-xl dark:border-slate-700 dark:bg-slate-900"
      >
        <PlaceTarget
          icon={<MyDocumentsIcon />}
          label={SIDEBAR_LABELS.myDocuments}
          teamId={null}
          folderId={null}
        />
        {folders.map((f) => (
          <PlaceTarget
            key={f.id}
            icon={<FolderSolidIcon />}
            label={breadcrumbOf(f.id)}
            teamId={null}
            folderId={f.id}
          />
        ))}
        {teams.map((t) => (
          <PlaceTarget
            key={t.id}
            icon={<TeamIcon />}
            label={t.name}
            teamId={t.id}
            folderId={null}
          />
        ))}
        <TrashTarget />
      </div>
    </div>
  );
}

function useShelfPlaces() {
  const { folders, folderById, teams } = useExplorer();
  return useMemo(() => {
    const breadcrumbOf = (id: string) => {
      const names: string[] = [];
      const seen = new Set<string>();
      for (let f = folderById.get(id); f && !seen.has(f.id);) {
        seen.add(f.id);
        names.unshift(f.name);
        f = f.parentId ? folderById.get(f.parentId) : undefined;
      }
      return names.join(' / ');
    };
    const sorted = [...folders].sort((a, b) =>
      breadcrumbOf(a.id).localeCompare(breadcrumbOf(b.id)),
    );
    return { folders: sorted, teams, breadcrumbOf };
  }, [folders, folderById, teams]);
}

function PlaceTarget({
  icon,
  label,
  teamId,
  folderId,
}: {
  icon: ReactNode;
  label: string;
  teamId: string | null;
  folderId: string | null;
}) {
  const drop = useExplorerDropTarget({ teamId, folderId });
  return (
    <div {...drop.handlers} className={`${TARGET} ${drop.isDragOver ? OVER : RESTING}`}>
      <span aria-hidden className="shrink-0">
        {icon}
      </span>
      <span className="truncate">{label}</span>
    </div>
  );
}

function TrashTarget() {
  const { deleteDocument, deleteDocuments } = useExplorer();
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  const accepts = (e: DragEvent) => explorerDragKind([...e.dataTransfer.types]) === 'document';
  return (
    <div
      onDragEnter={(e) => {
        if (!accepts(e)) return;
        depth.current += 1;
        setOver(true);
      }}
      onDragOver={(e) => {
        if (!accepts(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
      }}
      onDragLeave={() => {
        depth.current = Math.max(0, depth.current - 1);
        if (depth.current === 0) setOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        const ids = draggedDocumentIds(e.dataTransfer);
        if (ids.length === 1) void deleteDocument(ids[0]!);
        else if (ids.length > 1) void deleteDocuments(ids);
      }}
      className={`${TARGET} ${over ? OVER : RESTING}`}
    >
      <TrashIcon />
      <span>Trash</span>
    </div>
  );
}
