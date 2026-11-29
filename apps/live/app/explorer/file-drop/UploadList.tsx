'use client';

// The upload list (docs/specs/013-workspace/explorer-file-drop.md "The upload list"): every dropped file with its
// progress and outcome, the batch's progress, Retry for a failure, and Close. It closes by itself a while after every
// file is added; a failure keeps it open.
import Link from 'next/link';
import { useEffect } from 'react';
import { UploadQueue, type UploadEntry } from '@/lib/explorer-file-drop/upload-queue';
import { useFileDrop } from './FileDropContext';
import { THIS_BROWSER_PLACE_KEY } from './file-drop-words';
import { explorerPathFor } from '../routes';

/** (default) How long the list stays once every file is added. Safe range: 3,000 to 15,000 ms. */
export const FILE_DROP_LIST_LINGER_MS = 6_000;

const STATE_WORDS: Record<Exclude<UploadEntry['state'], 'failed'>, string> = {
  waiting: 'Waiting',
  uploading: 'Uploading',
  added: 'Added',
};

const percent = (share: number) => Math.round(share * 100);

function Bar({ label, share, failed = false }: { label: string; share: number; failed?: boolean }) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent(share)}
      className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"
    >
      {/* No width transition under reduced motion: the bar jumps to its value. */}
      <div
        className={`h-full rounded-full motion-safe:transition-[width] motion-safe:duration-200 ${failed ? 'bg-red-600 dark:bg-red-400' : 'bg-brand-600 dark:bg-brand-400'}`}
        style={{ width: `${percent(share)}%` }}
      />
    </div>
  );
}

function Row({ entry, onRetry }: { entry: UploadEntry; onRetry: () => void }) {
  const failed = entry.state === 'failed';
  return (
    <li
      className="flex flex-col gap-1 py-2"
      data-upload-state={entry.state}
      data-upload-preview={entry.preview}
    >
      <div className="flex items-center justify-between gap-2">
        {/* Once made, the name opens it: the way to a document that landed out of view (a folder, This Browser). */}
        {entry.documentId ? (
          <Link
            href={`/document/${entry.documentId}`}
            className="min-w-0 truncate text-body text-slate-900 underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-brand-600 dark:text-slate-50"
          >
            {entry.file.name}
          </Link>
        ) : (
          <span className="min-w-0 truncate text-body text-slate-900 dark:text-slate-50">
            {entry.file.name}
          </span>
        )}
        {failed ? (
          <button
            type="button"
            onClick={onRetry}
            aria-label={`Retry ${entry.file.name}`}
            className="shrink-0 rounded-control px-2 text-supporting text-brand-700 hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-brand-600 dark:text-brand-300 dark:hover:bg-brand-500/15"
          >
            Retry
          </button>
        ) : (
          <span className="shrink-0 text-supporting text-slate-600 dark:text-slate-300">
            {STATE_WORDS[entry.state]}
          </span>
        )}
      </div>
      <Bar label={entry.file.name} share={failed ? 1 : entry.share} failed={failed} />
      {failed ? (
        <span className="text-supporting text-red-700 dark:text-red-300">{entry.reason}</span>
      ) : null}
    </li>
  );
}

export function UploadList() {
  const drop = useFileDrop();
  const queue = drop?.queue ?? UploadQueue.empty();
  const title = UploadQueue.title(queue);
  const settled = UploadQueue.isSettled(queue);
  const failures = UploadQueue.hasFailures(queue);
  const close = drop?.close;
  const keptInThisBrowser = settled && drop?.arrivals?.placeKey === THIS_BROWSER_PLACE_KEY;

  useEffect(() => {
    if (!close || !title || !settled || failures) return undefined;
    const timer = setTimeout(close, FILE_DROP_LIST_LINGER_MS);
    return () => clearTimeout(timer);
  }, [close, title, settled, failures]);

  if (!drop || !title) return null;
  return (
    <section
      aria-label="Uploads"
      className="fixed bottom-16 right-4 z-[var(--z-popover)] w-80 max-w-[calc(100vw-2rem)] rounded-surface border border-slate-200 bg-white p-3 shadow-lg dark:border-slate-700 dark:bg-slate-800"
    >
      <div className="flex items-center justify-between gap-2">
        {/* The outcome is announced once, as the title changes. */}
        <div role="status" aria-live="polite">
          <h2 className="text-body text-slate-900 dark:text-slate-50">{title}</h2>
          {/* Kept in this browser, they are listed in This Browser, not where they were dropped. */}
          {keptInThisBrowser ? (
            <Link
              href={explorerPathFor({ kind: 'offline' })}
              className="text-supporting text-brand-700 underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-brand-600 dark:text-brand-300"
            >
              Open This Browser
            </Link>
          ) : null}
        </div>
        <div className="flex items-center gap-1">
          {failures && settled && queue.entries.filter((e) => e.state === 'failed').length > 1 ? (
            <button
              type="button"
              onClick={drop.retryAll}
              className="rounded-control px-2 text-supporting text-brand-700 hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-brand-600 dark:text-brand-300 dark:hover:bg-brand-500/15"
            >
              Retry all
            </button>
          ) : null}
          <button
            type="button"
            onClick={drop.close}
            className="rounded-control px-2 text-supporting text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-brand-600 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            Close
          </button>
        </div>
      </div>
      <div className="mt-2">
        <Bar label={title} share={UploadQueue.progress(queue)} />
      </div>
      <ul className="mt-1 max-h-64 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-700">
        {queue.entries.map((entry) => (
          <Row key={entry.file.id} entry={entry} onRetry={() => drop.retry(entry.file.id)} />
        ))}
      </ul>
    </section>
  );
}
