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
// How many surfaces say their content is on its way: while one does, the longest wait begins again as it ends.
let coming = 0;
const waiting = new Set<() => void>();

/** The opened tab's content is drawn: whatever waits for it runs. Only the first call counts. */
export function noteOpenedContentDrawn(kind: string): void {
  if (drawn) return;
  drawn = true;
  debugLog(`[open] content drawn kind=${kind} ms=${Math.round(performance.now())}`);
  for (const run of [...waiting]) run();
}

/**
 * A surface's content is on its way and it will say how that ends: until the answer is called, what waits for the opened
 * content waits past its longest wait. For a surface that opens over a slow network longer than that wait, with a
 * download of its own that nothing should share the network with.
 */
export function openedContentComing(): () => void {
  coming += 1;
  let ended = false;
  return () => {
    if (ended) return;
    ended = true;
    coming -= 1;
  };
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
  const capped = () => {
    if (coming > 0) {
      cap = setTimeout(capped, OPENED_CONTENT_MAX_WAIT_MS);
      return;
    }
    debugLog('[open] content wait capped', { ms: OPENED_CONTENT_MAX_WAIT_MS });
    go();
  };
  let cap = setTimeout(capped, OPENED_CONTENT_MAX_WAIT_MS);
  waiting.add(go);
  return () => {
    clearTimeout(cap);
    waiting.delete(go);
  };
}

/** Tests only: a fresh page. */
export function resetOpenedContentForTests(): void {
  drawn = false;
  coming = 0;
  waiting.clear();
}
