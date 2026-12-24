'use client';

// The wall itself (docs/specs/013-workspace/explorer-designs.md "Lightbox"): folders as stacks, then every picture under
// the day, week or month it last changed, edge to edge.
import { useMemo, type PointerEvent } from 'react';
import { useRelativeNow } from '@/lib/relative-time';
import { useExplorer } from '../../ExplorerContext';
import { documentEntryPropsFor } from '../../explorer-view-props';
import { ENTRY_ATTRIBUTE } from '../../useExplorerSelection';
import type { PaneModel } from '../../usePaneModel';
import { blocksOf, LazyBlock } from '../kit/LazyGroups';
import { groupByTime } from '../kit/time-groups';
import type { DesignList } from '../kit/useDesignList';
import { FolderStack } from './FolderStack';
import { Print, type Edge } from './Print';
import { readOut } from './readout';
import type { PaneDocument } from '../../views';
import { EDGE_PX, gapAt, ROW_GAP_PX, wallHeight, type WallGrid } from './wall';

/** Enough to fill any screen at the smallest size. */
const FIRST_TILES = 60;

export function Wall({
  list,
  pane,
  grid,
  step,
}: {
  list: DesignList;
  pane: PaneModel;
  grid: WallGrid;
  step: number;
}) {
  const { loading, lensResult } = useExplorer();
  const now = useRelativeNow();
  const ranked = list.narrowed && lensResult.text.length > 0;
  // One unbroken wall: a group's name stands over its first picture.
  const prints = useMemo<{ doc: PaneDocument; edge: Edge | null }[]>(() => {
    if (ranked)
      return list.documents.map((doc, i) => ({
        doc,
        edge: i === 0 ? { label: 'Best matches', date: null } : null,
      }));
    return groupByTime(list.documents, now).flatMap((group) =>
      group.items.map((doc, i) => ({
        doc,
        edge: i === 0 ? { label: group.label, date: group.date } : null,
      })),
    );
  }, [ranked, list.documents, now]);
  const gap = gapAt(step);
  // A block ends on a full row, so its height is exact and the next one starts at the left.
  const size = Math.max(grid.columns, Math.floor(60 / grid.columns) * grid.columns);
  const style = {
    display: 'grid',
    gridTemplateColumns: `repeat(${grid.columns}, minmax(0, 1fr))`,
    columnGap: gap,
    rowGap: ROW_GAP_PX,
    paddingBottom: ROW_GAP_PX,
  } as const;
  const idOf = (e: PointerEvent) =>
    (e.target as Element).closest(`[${ENTRY_ATTRIBUTE}]`)?.getAttribute(ENTRY_ATTRIBUTE) ?? null;
  if (loading) return <WallSkeleton grid={grid} style={style} />;
  let from = 0;
  return (
    <div
      onPointerOver={(e) => readOut(idOf(e))}
      onPointerLeave={() => readOut(null)}
      onFocus={(e) =>
        readOut(e.target.closest(`[${ENTRY_ATTRIBUTE}]`)?.getAttribute(ENTRY_ATTRIBUTE) ?? null)
      }
    >
      {list.folders.length > 0 ? (
        <ul aria-label="Folders" style={style}>
          {list.folders.map((folder, i) => (
            <FolderStack
              key={folder.id}
              folder={folder}
              grid={grid}
              ownerId={pane.documentViewProps.ownerId}
              edge={i === 0 ? { label: 'Folders', date: null } : null}
            />
          ))}
        </ul>
      ) : null}
      {blocksOf('wall', prints, size).map((block) => {
        const start = from;
        from += block.items.length;
        return (
          <LazyBlock
            key={block.key}
            height={wallHeight(block.items.length, grid)}
            eager={start < FIRST_TILES}
          >
            {() => (
              <ul aria-label="Documents" style={style}>
                {block.items.map(({ doc, edge }) => (
                  <Print
                    key={doc.id}
                    entry={documentEntryPropsFor(pane.documentViewProps, doc)}
                    grid={grid}
                    edge={edge}
                  />
                ))}
              </ul>
            )}
          </LazyBlock>
        );
      })}
    </div>
  );
}

function WallSkeleton({ grid, style }: { grid: WallGrid; style: React.CSSProperties }) {
  return (
    <div aria-hidden>
      <div style={style}>
        {Array.from({ length: grid.columns * 3 }, (_, i) => (
          <span
            key={i}
            className="block"
            style={{ height: grid.row - ROW_GAP_PX, paddingTop: EDGE_PX }}
          >
            <span
              className="block rounded-control bg-slate-200 motion-safe:animate-pulse dark:bg-slate-800"
              style={{ height: grid.picture }}
            />
          </span>
        ))}
      </div>
    </div>
  );
}
