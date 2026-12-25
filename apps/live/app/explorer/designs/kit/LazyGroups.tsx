'use client';

// A long grouped list that draws only the groups near the view (docs/specs/013-workspace/explorer-structure.md "Long
// lists"): the rest are room of exactly their height, so the scrollbar and a jump to any group are right from the first
// frame. A group once drawn stays, so focus and pictures are never lost. A big group is cut into blocks.
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';

/** The most entries drawn as one block: under a screenful, so a place opens with what is seen and little more. */
export const BLOCK_ENTRIES = 12;
/** Room past each edge of the view in which blocks are drawn. */
const OVERSCAN_PX = 900;

export type Block<D> = {
  key: string;
  items: D[];
  /** Where its first entry stands in the whole list. */
  start: number;
};

/** Where each group's first entry stands in the whole list. */
export function startsOf(groups: readonly { items: readonly unknown[] }[]): number[] {
  let at = 0;
  return groups.map((group) => {
    const start = at;
    at += group.items.length;
    return start;
  });
}

/** A group's entries as blocks of at most `size`, so one busy month never draws all at once. */
export function blocksOf<D>(
  key: string,
  items: readonly D[],
  { size = BLOCK_ENTRIES, start = 0 }: { size?: number; start?: number } = {},
): Block<D>[] {
  const blocks: Block<D>[] = [];
  for (let i = 0; i < items.length; i += size)
    blocks.push({ key: `${key}:${i / size}`, items: items.slice(i, i + size), start: start + i });
  return blocks;
}

/** Whether an entry stands in the first screenful, which is drawn with the place itself. */
export const inFirstScreen = (start: number, entryPx: number, perRow = 1) =>
  Math.floor(start / perRow) * entryPx < window.innerHeight;

/** Draws `children` once near the view; until then, room of `height`. */
export function LazyBlock({
  height,
  eager,
  root,
  children,
  className,
}: {
  /** As drawn: px, or a length that grows with the text (`rem`). */
  height: number | string;
  /** The box the list scrolls in; none is the window. */
  root?: RefObject<HTMLElement | null>;
  /** In the first screenful: drawn at once. */
  eager: boolean;
  children: () => ReactNode;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(eager);
  const drawn = near || eager;
  useEffect(() => {
    const el = box.current;
    if (drawn || !el) return;
    const seen = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setNear(true);
      },
      { root: root?.current ?? null, rootMargin: `${OVERSCAN_PX}px 0px` },
    );
    seen.observe(el);
    return () => seen.disconnect();
  }, [drawn, root]);
  return (
    <div ref={box} className={className} style={drawn ? undefined : { height }}>
      {drawn ? children() : null}
    </div>
  );
}
