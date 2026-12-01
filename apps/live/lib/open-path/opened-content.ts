'use client';

import { debugLog } from '@/lib/debug-log';

// The opened tab's content drawn (docs/specs/016-platform/web-performance.md "Surfaces someone opens"): the code
// fetched ahead for what someone may open next waits for it, so that fetch never shares the network or the main
// thread with the opening's own code and data. Each kind says it once its content is drawn: a text document's
// writing, a spreadsheet's sheet, a PDF's first page, the board. Once a page: what is fetched ahead is fetched once.

// How long the fetch ahead waits for the opened content at most (from when it asks): an opened tab that fails to
// draw, or a kind that never says so, still gets it. Above the slowest open measured on a slow device (about 12 s).
export const OPENED_CONTENT_MAX_WAIT_MS = 15_000;

let drawn = false;
const waiting = new Set<() => void>();

/** The opened tab's content is drawn: whatever waits for it runs. Only the first call counts. */
export function noteOpenedContentDrawn(kind: string): void {
  if (drawn) return;
  drawn = true;
  debugLog(`[open] content drawn kind=${kind} ms=${Math.round(performance.now())}`);
  for (const run of [...waiting]) run();
}

/** Runs `run` once the opened content is drawn (at once if it is), or after the longest wait. Returns a cancel. */
export function afterOpenedContent(run: () => void): () => void {
  if (drawn) {
    run();
    return () => {};
  }
  const go = () => {
    clearTimeout(cap);
    waiting.delete(go);
    run();
  };
  const cap = setTimeout(() => {
    debugLog('[open] content wait capped', { ms: OPENED_CONTENT_MAX_WAIT_MS });
    go();
  }, OPENED_CONTENT_MAX_WAIT_MS);
  waiting.add(go);
  return () => {
    clearTimeout(cap);
    waiting.delete(go);
  };
}

/** Tests only: a fresh page. */
export function resetOpenedContentForTests(): void {
  drawn = false;
  waiting.clear();
}
