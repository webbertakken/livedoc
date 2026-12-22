'use client';

// A PDF's comments in the margin (docs/specs/035-pdf-documents/comments.md "Anchors", "Threads"): every open thread's
// card level with its mark and the draft's level with the selected text it comments on, in a column beside the page,
// or over the page's right edge where the window has no room for it; stacked down where two would overlap, the
// selected one level with its mark and the others making room. Placed from what the pages draw, again on every scroll
// and layout; a card whose mark is not drawn or is out of view is not shown.
import { useEffect, useRef, useState } from 'react';
import { PdfFileThreads } from '@livedoc/pdf-documents';
import { isFileComment } from '@/lib/office/review/office-comments';
import { OfficeDraftCard, OfficeThreadCard } from '@/components/office/review/OfficeThreadCard';
import { PdfThreadStateMenu } from './PdfThreadStateMenu';
import type { OfficeCommenter } from '@/lib/office/review/office-commenter';
import { stackCards, type CardWanted } from '@/lib/office/review/stack-cards';
import type { PdfReadingState } from '@/lib/pdf-document/usePdfReading';
import type { PdfThreadsState } from '@/lib/pdf-document/usePdfThreads';
import type { PdfViewStore } from '@/lib/pdf-document/usePdfView';

/** (default) The column's width and its gap from the page, in CSS pixels: a text document's. */
export const PDF_MARGIN_WIDTH_PX = 280;
export const PDF_MARGIN_GAP_PX = 16;

/** The draft's card's id in the column. */
const DRAFT = 'draft';

type Place = { readonly left: number; readonly top: number };
type Layout = { readonly left: number; readonly tops: ReadonlyMap<string, number> };

const NO_LAYOUT: Layout = { left: 0, tops: new Map() };

/** Where the card goes in the host, level with `anchor`'s top, beside its page; null where the anchor is out of view. */
export function marginPlace(
  host: DOMRect,
  anchor: DOMRect,
  page: DOMRect | null,
  width = PDF_MARGIN_WIDTH_PX,
): Place | null {
  if (anchor.bottom < host.top || anchor.top > host.bottom) return null;
  const right = (page ?? anchor).right - host.left;
  return {
    left: Math.max(0, Math.min(right + PDF_MARGIN_GAP_PX, host.width - width - PDF_MARGIN_GAP_PX)),
    top: anchor.top - host.top,
  };
}

/** How a card names itself to a screen reader: its first author and its anchor ("on an area, page 3"). */
export const cardLabel = (author: string | undefined, anchor: string | undefined): string =>
  `Comment by ${author || 'someone'}${anchor ? ` ${anchor}` : ''}`;

// Where one anchor is, as the pages draw it: the draft's selected text or mark, or a thread's mark.
function placeOf(
  host: HTMLElement,
  pages: HTMLElement,
  anchor: string,
  draftMark: string | null,
): Place | null {
  const mark = anchor === DRAFT ? draftMark : anchor;
  // A Note's or an Insert text's draft is drawn as the overlay's draft; a text draft as the selection.
  const note =
    anchor === DRAFT && mark === null
      ? pages.querySelectorAll('[data-pdf-draft="note"], [data-pdf-draft="insert"]')
      : null;
  const drawn =
    note && note.length > 0
      ? [...note]
      : mark === null
        ? [...pages.querySelectorAll('[data-pdf-text-selection] polygon')]
        : [...pages.querySelectorAll(`[data-pdf-mark-control="${CSS.escape(mark)}"]`)];
  if (drawn.length === 0) return null;
  const rects = drawn.map((el) => el.getBoundingClientRect());
  const top = Math.min(...rects.map((r) => r.top));
  const bottom = Math.max(...rects.map((r) => r.bottom));
  const box = new DOMRect(rects[0]!.left, top, rects[0]!.width, bottom - top);
  const page = drawn[0]!.closest('[data-pdf-page]')?.getBoundingClientRect() ?? null;
  return marginPlace(host.getBoundingClientRect(), box, page);
}

/** The column's layout: each shown card's top, stacked, the raised one level with its anchor; the column's left. */
function layoutOf(
  host: HTMLElement,
  pages: HTMLElement,
  column: HTMLElement,
  anchors: readonly string[],
  raised: string | null,
  draftMark: string | null,
): Layout {
  const height = (id: string) =>
    column.querySelector<HTMLElement>(`[data-thread-card="${CSS.escape(id)}"]`)?.offsetHeight ?? 0;
  const wanted: (CardWanted & { left: number })[] = [];
  for (const id of anchors) {
    const place = placeOf(host, pages, id, draftMark);
    if (place) wanted.push({ id, top: place.top, height: height(id), left: place.left });
  }
  // In the anchors' order down the pages; the draft before a card level with it.
  wanted.sort((a, b) => a.top - b.top || (a.id === DRAFT ? -1 : b.id === DRAFT ? 1 : 0));
  const pivot = wanted.find((w) => w.id === raised) ?? wanted[0];
  return { left: pivot?.left ?? 0, tops: stackCards(wanted, pivot?.id ?? null) };
}

export function PdfThreadMargin({
  threads,
  commenter,
  selfUserId,
  pages,
  view,
  onExit,
  reading,
}: {
  threads: PdfThreadsState;
  /** The reader's own read state and ticks (comments.md "Threads"); none where the host keeps none. */
  reading?: PdfReadingState;
  commenter: OfficeCommenter | null;
  /** The reader's account, so a thread assigned to them reads "Assigned to you". */
  selfUserId: string | null;
  /** The pages' scroller: the anchors are read from what it draws. */
  pages: HTMLElement | null;
  /** Told on every scroll and layout of the pages. */
  view: PdfViewStore;
  /** The card let go of the keys: the pages take them. */
  onExit: () => void;
}) {
  const column = useRef<HTMLDivElement | null>(null);
  const [layout, setLayout] = useState<Layout>(NO_LAYOUT);
  const { draft, selected } = threads;
  const open = threads.threads.filter((t) => !t.resolved);
  const drafting = draft !== null && commenter !== null;
  const draftMark = draft && 'mark' in draft ? draft.mark : null;
  const anchors = [...(drafting ? [DRAFT] : []), ...open.map((t) => t.mark)];
  const key = anchors.join(' ');
  const raised = drafting ? DRAFT : selected;

  useEffect(() => {
    const host = column.current?.parentElement;
    const own = column.current;
    if (!key || !pages || !host || !own) return undefined;
    const ids = key.split(' ');
    let frame = 0;
    // Read once the pages have drawn what changed, and again once the cards' heights are known.
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() =>
        setLayout(layoutOf(host, pages, own, ids, raised, draftMark)),
      );
    };
    measure();
    const stop = view.subscribe(measure);
    const resized = new ResizeObserver(measure);
    resized.observe(host);
    resized.observe(own);
    // A mark drawn after the threads came (a PDF opened with threads in it): its card placed then, nothing scrolled.
    const drawn = new MutationObserver(measure);
    drawn.observe(pages, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(frame);
      stop();
      resized.disconnect();
      drawn.disconnect();
    };
  }, [key, pages, view, raised, draftMark]);

  if (!key) return null;
  const at = (id: string) => {
    const top = layout.tops.get(id);
    return top === undefined
      ? { className: 'invisible absolute', style: { top: 0, width: PDF_MARGIN_WIDTH_PX } }
      : { className: 'absolute', style: { top, width: PDF_MARGIN_WIDTH_PX } };
  };
  // Out of sight until a card has its place: a mark is drawn only once the pages are laid out, and before then the
  // column stands where the pages' side is not yet known; its move in sight would shift the layout (performance.md
  // "Layout shift while opening").
  const placed = layout.tops.size > 0;
  return (
    <div
      ref={column}
      data-pdf-thread-margin=""
      className={`pointer-events-none absolute inset-y-0 z-20${placed ? '' : ' invisible'}`}
      style={{ left: layout.left, width: PDF_MARGIN_WIDTH_PX }}
    >
      {drafting ? (
        <div {...at(DRAFT)} data-pdf-thread-card={DRAFT}>
          <div className="pointer-events-auto">
            <OfficeDraftCard
              key={draftMark ?? DRAFT}
              commenter={commenter}
              placed={layout.tops.has(DRAFT)}
              focusOnPlace={!(draft && 'mark' in draft && !draft.focus)}
              onTyped={threads.typed}
              onSend={threads.send}
              onCancel={() => {
                threads.cancel();
                onExit();
              }}
            />
          </div>
        </div>
      ) : null}
      {open.map((thread) => {
        const onlyInFile = thread.comments.every(PdfFileThreads.isFiles);
        return (
          <div key={thread.mark} {...at(thread.mark)} data-pdf-thread-card={thread.mark}>
            <div className="pointer-events-auto">
              <OfficeThreadCard
                thread={{ id: thread.mark, resolved: thread.resolved, comments: thread.comments }}
                label={cardLabel(
                  thread.comments[0]?.author.name,
                  threads.rows.find((r) => r.id === thread.mark)?.label,
                )}
                selected={!drafting && selected === thread.mark}
                commenter={commenter}
                onSelect={() => threads.select(thread.mark)}
                onReply={(text, mentions, assignee) =>
                  threads.reply(thread.mark, text, mentions, assignee)
                }
                onEdit={(comment, text) => threads.edit(thread.mark, comment, text)}
                onRemove={(comment) => threads.remove(thread.mark, comment)}
                onResolve={(resolved) => threads.resolve(thread.mark, resolved)}
                onStep={threads.step}
                onExit={() => {
                  threads.letGo();
                  onExit();
                }}
                onReact={(comment, emoji, on) => threads.react(thread.mark, comment, emoji, on)}
                names={threads.names}
                selfUserId={selfUserId}
                onlyInFile={onlyInFile}
                keptAsWritten={isFileComment}
                reading={reading?.cardReading(thread.mark)}
                review={
                  <PdfThreadStateMenu
                    states={thread.states}
                    onGive={
                      commenter && !onlyInFile
                        ? (state) => threads.setState(thread.mark, state)
                        : undefined
                    }
                  />
                }
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
