'use client';

// A PDF's comments in the margin (docs/specs/035-pdf-documents/comments.md "Anchors", "Threads"): the draft's card
// level with the selected text it comments on, and the selected thread's card level with its mark, in a column beside
// the page, or over the page's right edge where the window has no room for it. Placed from what the pages draw, again
// on every scroll and layout; hidden while its anchor is out of view.
import { useEffect, useRef, useState } from 'react';
import { OfficeDraftCard, OfficeThreadCard } from '@/components/office/review/OfficeThreadCard';
import type { OfficeCommenter } from '@/lib/office/review/office-commenter';
import type { PdfThreadsState } from '@/lib/pdf-document/usePdfThreads';
import type { PdfViewStore } from '@/lib/pdf-document/usePdfView';

/** (default) The column's width and its gap from the page, in CSS pixels: a text document's. */
export const PDF_MARGIN_WIDTH_PX = 280;
export const PDF_MARGIN_GAP_PX = 16;

/** How a card names itself to a screen reader: its first author and its anchor ("on an area, page 3"). */
export const cardLabel = (author: string | undefined, anchor: string | undefined): string =>
  `Comment by ${author || 'someone'}${anchor ? ` ${anchor}` : ''}`;

type Place = { readonly left: number; readonly top: number };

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

// What the card is level with: the draft's selected text, or the selected thread's mark, as the pages draw them.
function anchorOf(pages: HTMLElement, draft: boolean, mark: string | null): Element[] {
  if (draft) return [...pages.querySelectorAll('[data-pdf-text-selection] polygon')];
  return mark ? [...pages.querySelectorAll(`[data-pdf-mark="${CSS.escape(mark)}"]`)] : [];
}

function placeOf(host: HTMLElement, pages: HTMLElement, draft: boolean, mark: string | null) {
  const drawn = anchorOf(pages, draft, mark);
  if (drawn.length === 0) return null;
  const rects = drawn.map((el) => el.getBoundingClientRect());
  const top = Math.min(...rects.map((r) => r.top));
  const bottom = Math.max(...rects.map((r) => r.bottom));
  const anchor = new DOMRect(rects[0]!.left, top, rects[0]!.width, bottom - top);
  const page = drawn[0]!.closest('[data-pdf-page]')?.getBoundingClientRect() ?? null;
  return marginPlace(host.getBoundingClientRect(), anchor, page);
}

export function PdfThreadMargin({
  threads,
  commenter,
  selfUserId,
  pages,
  view,
  onExit,
}: {
  threads: PdfThreadsState;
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
  const [place, setPlace] = useState<Place | null>(null);
  const { draft, selected } = threads;
  const thread = selected ? threads.threads.find((t) => t.mark === selected) : undefined;
  const shown = draft !== null || thread !== undefined;

  useEffect(() => {
    const host = column.current?.parentElement;
    if (!shown || !pages || !host) return undefined;
    let frame = 0;
    // Read once the pages have drawn what changed.
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setPlace(placeOf(host, pages, draft !== null, selected)));
    };
    measure();
    const stop = view.subscribe(measure);
    const resized = new ResizeObserver(measure);
    resized.observe(host);
    return () => {
      cancelAnimationFrame(frame);
      stop();
      resized.disconnect();
    };
  }, [shown, pages, view, draft, selected]);

  if (!shown) return null;
  return (
    <div
      ref={column}
      data-pdf-thread-margin=""
      className={`absolute z-20 ${place ? '' : 'invisible'}`}
      style={{ width: PDF_MARGIN_WIDTH_PX, ...(place ?? { left: 0, top: 0 }) }}
    >
      {draft && commenter ? (
        <OfficeDraftCard
          commenter={commenter}
          placed={place !== null}
          onSend={threads.send}
          onCancel={() => {
            threads.cancel();
            onExit();
          }}
        />
      ) : thread ? (
        <OfficeThreadCard
          thread={{ id: thread.mark, resolved: thread.resolved, comments: thread.comments }}
          label={cardLabel(
            thread.comments[0]?.author.name,
            threads.rows.find((r) => r.id === thread.mark)?.label,
          )}
          selected
          commenter={commenter}
          onSelect={() => threads.go(thread.mark)}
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
        />
      ) : null}
    </div>
  );
}
