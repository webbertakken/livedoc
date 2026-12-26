'use client';

// What the room refused and took back out of this page (docs/specs/034-text-documents/live-editing-and-storage.md
// "Refused edits"): said once above the writing until its author puts it away, with the words that went, to copy.
import { useRef, useState, useSyncExternalStore } from 'react';
import { debugLog } from '@/lib/debug-log';
import type { DroppedSource } from '@/lib/live-tab/live-tab-room-binding';
import { droppedChangeNotice } from '@/lib/text-document/text-document-dropped';

const NOTHING_DROPPED: DroppedSource = {
  get: () => null,
  subscribe: () => () => {},
  putAway: () => {},
};
const BUTTON =
  'touch-target relative rounded-full px-3 py-1 text-body font-medium underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-current';

export function TextDocumentDroppedNotice({
  source,
  onPutAway,
}: {
  source: DroppedSource | null;
  // The notice is gone and its buttons with it: the caret goes back to the writing.
  onPutAway: () => void;
}) {
  const { subscribe, get, putAway } = source ?? NOTHING_DROPPED;
  const dropped = useSyncExternalStore(subscribe, get, get);
  const quote = useRef<HTMLQuoteElement | null>(null);
  // Which notice was copied from: a later one starts anew.
  const [copy, setCopy] = useState<{ of: object; said: string } | null>(null);
  const said = copy && copy.of === dropped ? copy.said : '';
  const words = dropped?.words.join('\n') ?? '';
  const onCopy = async () => {
    if (!dropped) return;
    try {
      await navigator.clipboard.writeText(words);
      setCopy({ of: dropped, said: 'Copied' });
    } catch (error) {
      debugLog('[text-document] dropped-copy refused', { error: String(error) });
      if (quote.current) window.getSelection()?.selectAllChildren(quote.current);
      setCopy({ of: dropped, said: 'Select it and copy it yourself' });
    }
  };
  return (
    <div
      className={
        dropped
          ? 'flex flex-col gap-2 border-b border-amber-300 bg-amber-50 px-4 py-2 text-body text-amber-950 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-50'
          : 'contents'
      }
      data-dropped-changes={dropped ? '' : undefined}
    >
      <div className={dropped ? 'flex flex-wrap items-center gap-x-3 gap-y-1' : 'contents'}>
        {/* Always in the page, so that a screen reader hears what is written into it. */}
        <p role="status" className={dropped ? 'min-w-0 flex-1 basis-80' : 'sr-only'}>
          {dropped ? droppedChangeNotice(dropped) : ''}
        </p>
        {dropped ? (
          <div className="-mx-3 flex items-center gap-1">
            <span role="status" className="text-supporting">
              {said}
            </span>
            {words ? (
              <button type="button" className={BUTTON} onClick={() => void onCopy()}>
                Copy
              </button>
            ) : null}
            <button
              type="button"
              className={BUTTON}
              onClick={() => {
                putAway();
                onPutAway();
              }}
            >
              Dismiss
            </button>
          </div>
        ) : null}
      </div>
      {words ? (
        <blockquote
          ref={quote}
          // A long one scrolls, by the keyboard too.
          tabIndex={0}
          aria-label="What you wrote"
          className="max-h-32 overflow-y-auto border-l-2 border-current pl-3 break-words whitespace-pre-wrap outline-none select-text focus-visible:ring-2 focus-visible:ring-current"
        >
          {words}
        </blockquote>
      ) : null}
    </div>
  );
}
