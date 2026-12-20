'use client';

// A comparison over the whole window (docs/specs/035-pdf-documents/document-tools.md "The compare view"): a bar with
// "Compare", the two named, the summary, Previous, Next and Close; the list of differences at the side; and the pages,
// rows of matched pairs in one scroll so they scroll together, an added or removed page beside an empty place saying
// so. Next and Previous step through the list, wrapping round; the difference stepped to is selected, scrolled into
// view and ringed. A modal, as View signed version is: Tab stays inside, Escape closes it. Compared as text only, the
// rows are page i beside page i, a page past the other side's last beside "No page".
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type RefObject,
  type SyntheticEvent,
} from 'react';
import type { CompareDifference, ComparedPages } from '@livedoc/pdf-documents';
import { lucideDiff } from '@livedoc/icons/lucide';
import { Glyph, Portal, Prims, useFocusTrap } from '@livedoc/ui';
import { useModalGuard } from '@/hooks/ui/useModalGuard';
import { differenceName, PDF_COMPARE_COPY } from '@/lib/pdf-document/pdf-compare';
import { pdfPageDrawer } from '@/lib/pdf-document/pdf-page-drawer';
import type { PdfCompareShown, PdfComparing } from '@/lib/pdf-document/usePdfCompare';
import { HELD_MARGIN, NEAR_MARGIN, useWithin } from '@/lib/pdf-document/useWithin';
import { PdfComparePage, type CompareTint } from './PdfComparePage';

const BUTTON =
  'touch-target relative inline-flex h-row shrink-0 items-center rounded-full border border-(--office-line) px-4 text-body text-(--office-primary) outline-none hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus) disabled:opacity-40 disabled:hover:bg-transparent';

// The gap between the two columns and round them, in CSS pixels, and the widest a page is drawn.
const GAP = 16;
const MOST_WIDTH = 900;

const kept = (event: SyntheticEvent) => event.stopPropagation();

/** The row a difference sits in: its right page's, or a removed page's own; as text only, its words' page's. */
function rowOf(
  rows: readonly ComparedPages[],
  difference: CompareDifference,
  textOnly: boolean,
): number {
  if (textOnly && 'left' in difference && 'right' in difference)
    return difference.kind === 'deleted' ? difference.left : difference.right;
  return rows.findIndex((row) =>
    difference.kind === 'removed'
      ? row.kind === 'removed' && row.left === difference.left
      : row.kind !== 'removed' && row.right === difference.right,
  );
}

/** The tints of one side of a row: each difference's words or box on that side, the one stepped to marked. */
function tintsOf(
  differences: readonly CompareDifference[],
  side: 'left' | 'right',
  page: number,
  current: CompareDifference | null,
): CompareTint[] {
  return differences.flatMap((difference): CompareTint[] => {
    if (!('left' in difference) || !('right' in difference)) return [];
    if ((side === 'left' ? difference.left : difference.right) !== page) return [];
    const now = difference === current;
    if (
      difference.kind === 'replaced' ||
      difference.kind === 'inserted' ||
      difference.kind === 'deleted'
    ) {
      const span = side === 'left' ? difference.leftSpan : difference.rightSpan;
      return span ? [{ span, current: now }] : [];
    }
    const box =
      side === 'left'
        ? 'leftBox' in difference
          ? difference.leftBox
          : null
        : 'rightBox' in difference
          ? difference.rightBox
          : null;
    return box ? [{ box, current: now }] : [];
  });
}

/** The scroller's width, read as it changes. */
function useWidth(element: HTMLElement | null): number {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry?.contentRect.width ?? 0));
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return width;
}

function Rows({
  shown,
  current,
  rowElements,
}: {
  shown: PdfCompareShown;
  current: CompareDifference | null;
  rowElements: RefObject<Map<number, HTMLElement>>;
}) {
  const scroller = useRef<HTMLDivElement | null>(null);
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const width = useWidth(element);
  const column = Math.max(0, Math.min(MOST_WIDTH, (width - GAP * 3) / 2));
  const near = useWithin(scroller, NEAR_MARGIN);
  const held = useWithin(scroller, HELD_MARGIN);
  const drawers = useMemo(
    () => ({ left: pdfPageDrawer(shown.left.engine), right: pdfPageDrawer(shown.right.engine) }),
    [shown],
  );
  const { watch: watchNear } = near;
  const { watch: watchHeld } = held;
  const cell = (side: 'left' | 'right', index: number | undefined, row: number, empty: string) => {
    const sideShown = shown[side];
    const page = index === undefined ? undefined : sideShown.pages[index];
    if (index === undefined || !page) {
      // An empty place as tall as the page beside it, saying why.
      return (
        <div
          className="flex items-center justify-center rounded-control border border-dashed border-(--office-line) text-supporting text-(--office-muted)"
          style={{ width: column, minHeight: column * 0.5 }}
        >
          {empty}
        </div>
      );
    }
    const kind = shown.rows[row]!.kind;
    return (
      <PdfComparePage
        side={side}
        index={index}
        page={page}
        text={sideShown.texts[index] ?? null}
        tints={tintsOf(shown.differences, side, index, current)}
        width={column}
        drawer={drawers[side]}
        wanted={near.within.has(row)}
        held={held.within.has(row)}
        outline={!shown.textOnly && kind === (side === 'left' ? 'removed' : 'added')}
      />
    );
  };
  return (
    <div
      ref={(node) => {
        scroller.current = node;
        setElement(node);
      }}
      data-pdf-compare-pages=""
      className="min-w-0 flex-1 overflow-auto"
      style={{ padding: GAP }}
    >
      {column > 0
        ? shown.rows.map((row, at) => (
            <section
              key={at}
              ref={(node) => {
                watchNear(at, node);
                watchHeld(at, node);
                if (node) rowElements.current.set(at, node);
                else rowElements.current.delete(at);
              }}
              data-pdf-compare-row={row.kind}
              className="mb-4 grid justify-center"
              style={{ gridTemplateColumns: `${column}px ${column}px`, columnGap: GAP }}
            >
              {row.kind === 'moved' ? (
                <p className="col-span-2 mb-1 text-supporting text-(--office-muted)">
                  {PDF_COMPARE_COPY.movedFrom(row.left + 1)}
                </p>
              ) : null}
              {cell(
                'left',
                row.kind === 'added' ? undefined : row.left,
                at,
                shown.textOnly ? PDF_COMPARE_COPY.noPage : PDF_COMPARE_COPY.added,
              )}
              {cell(
                'right',
                row.kind === 'removed' ? undefined : row.right,
                at,
                shown.textOnly ? PDF_COMPARE_COPY.noPage : PDF_COMPARE_COPY.removed,
              )}
            </section>
          ))
        : null}
    </div>
  );
}

function Layer({ comparing, shown }: { comparing: PdfComparing; shown: PdfCompareShown }) {
  const layer = useRef<HTMLDivElement | null>(null);
  const titleId = useId();
  const lineId = useId();
  const listId = useId();
  useModalGuard(true);
  useFocusTrap(layer);
  const close = useRef<HTMLButtonElement | null>(null);
  useEffect(() => close.current?.focus(), []);
  const [at, setAt] = useState<number | null>(null);
  const [listShown, setListShown] = useState(false);
  const rowElements = useRef(new Map<number, HTMLElement>());
  const { differences, rows } = shown;
  const current = at === null ? null : (differences[at] ?? null);

  const go = useCallback(
    (to: number) => {
      setAt(to);
      const difference = differences[to];
      if (!difference) return;
      rowElements.current
        .get(rowOf(rows, difference, shown.textOnly))
        ?.scrollIntoView({ block: 'center', behavior: 'auto' });
    },
    [differences, rows, shown.textOnly],
  );
  const count = differences.length;
  const step = (by: 1 | -1) =>
    go(at === null ? (by === 1 ? 0 : count - 1) : (at + by + count) % count);

  return (
    <div
      ref={layer}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={lineId}
      tabIndex={-1}
      data-dialog-panel=""
      data-pdf-compare=""
      className="office-shell fixed inset-0 z-[var(--z-modal)] flex flex-col bg-(--office-ground) outline-none"
      onKeyDown={(event) => {
        kept(event);
        if (event.key !== 'Escape') return;
        event.preventDefault();
        comparing.close();
      }}
      onKeyUp={kept}
      onFocus={kept}
      onBlur={kept}
    >
      <div className="flex flex-wrap items-center gap-3 border-b border-(--office-line) bg-(--office-chrome) px-4 py-2 text-(--office-ink)">
        <span aria-hidden="true" className="flex shrink-0 text-(--office-icon)">
          <Glyph size={20} units={24}>
            <Prims prims={lucideDiff} />
          </Glyph>
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <h2 id={titleId} className="text-body font-medium">
            {PDF_COMPARE_COPY.title}
          </h2>
          <p id={lineId} className="truncate text-supporting text-(--office-muted)">
            {shown.line}
          </p>
          <p data-pdf-compare-summary="" className="text-supporting text-(--office-ink)">
            {shown.summary}
            {shown.cut ? ` ${PDF_COMPARE_COPY.cut}` : ''}
          </p>
        </div>
        <button
          type="button"
          className={`${BUTTON} sm:hidden`}
          aria-expanded={listShown}
          aria-controls={listId}
          onClick={() => setListShown((was) => !was)}
        >
          {PDF_COMPARE_COPY.differences}
        </button>
        <button type="button" className={BUTTON} disabled={count === 0} onClick={() => step(-1)}>
          {PDF_COMPARE_COPY.previous}
        </button>
        <button type="button" className={BUTTON} disabled={count === 0} onClick={() => step(1)}>
          {PDF_COMPARE_COPY.next}
        </button>
        <button ref={close} type="button" className={BUTTON} onClick={comparing.close}>
          {PDF_COMPARE_COPY.close}
        </button>
      </div>
      <div className="relative flex min-h-0 flex-1">
        <nav
          id={listId}
          aria-label={PDF_COMPARE_COPY.differences}
          className={`w-72 shrink-0 overflow-auto border-r border-(--office-line) bg-(--office-chrome) max-sm:absolute max-sm:inset-y-0 max-sm:left-0 max-sm:z-10 max-sm:w-full ${listShown ? '' : 'max-sm:hidden'}`}
        >
          {count === 0 ? (
            <p className="p-4 text-supporting text-(--office-muted)">{PDF_COMPARE_COPY.none}</p>
          ) : (
            <ol className="py-1">
              {differences.map((difference, index) => (
                <li key={index}>
                  <button
                    type="button"
                    data-pdf-compare-difference={difference.kind}
                    aria-current={index === at ? 'true' : undefined}
                    onClick={() => {
                      setListShown(false);
                      go(index);
                    }}
                    className={`w-full px-4 py-2 text-left text-supporting outline-none hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus) focus-visible:ring-inset ${index === at ? 'bg-(--office-pressed) text-(--office-ink)' : 'text-(--office-ink)'}`}
                  >
                    {differenceName(difference)}
                  </button>
                </li>
              ))}
            </ol>
          )}
        </nav>
        <Rows shown={shown} current={current} rowElements={rowElements} />
      </div>
    </div>
  );
}

export function PdfCompareView({ comparing }: { comparing: PdfComparing }) {
  if (!comparing.shown) return null;
  return (
    <Portal>
      <Layer comparing={comparing} shown={comparing.shown} />
    </Portal>
  );
}
