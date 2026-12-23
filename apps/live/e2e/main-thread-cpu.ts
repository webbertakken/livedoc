import type { Browser, Page } from '@playwright/test';

// The page's main thread timed by the CPU it used, not by the clock on the wall: a task that waits while the machine
// runs something else uses none, so a busy runner does not make the page look slow.

export type TraceEvent = {
  name: string;
  ph: string;
  pid: number;
  tid: number;
  /** When it began, and how long it took on the clock, in microseconds. */
  ts?: number;
  dur?: number;
  /** The CPU time the thread used, in microseconds. */
  tdur?: number;
  args?: { name?: string; data?: { type?: string } };
};

const threadOf = (e: TraceEvent) => `${e.pid}:${e.tid}`;

/**
 * The longest task the page's main thread ran in the trace, in milliseconds of CPU time. With `during`, only the tasks
 * in which such an event happened count.
 */
export function longestMainThreadTaskCpuMs(
  events: readonly TraceEvent[],
  during?: (event: TraceEvent) => boolean,
): number {
  const mainThreads = new Set(
    events
      .filter((e) => e.name === 'thread_name' && e.args?.name === 'CrRendererMain')
      .map(threadOf),
  );
  const onMain = events.filter((e) => mainThreads.has(threadOf(e)));
  const moments = during ? onMain.filter(during) : [];
  const holdsOne = (task: TraceEvent) => {
    const start = task.ts ?? 0;
    const end = start + (task.dur ?? 0);
    return moments.some(
      (m) => threadOf(m) === threadOf(task) && (m.ts ?? 0) >= start && (m.ts ?? 0) <= end,
    );
  };
  const times = onMain
    .filter((e) => e.name === 'RunTask' && e.ph === 'X' && (!during || holdsOne(e)))
    .flatMap((e) => (e.tdur === undefined ? [] : [e.tdur]));
  if (times.length === 0)
    throw new Error('The trace holds no such main-thread task with its CPU time.');
  return Math.max(...times) / 1000;
}

/** A key pressed on the page. */
export const isKeystroke = (e: TraceEvent) =>
  e.name === 'EventDispatch' && /^key(down|press)$/.test(e.args?.data?.type ?? '');

/** Runs `work` and answers what the browser traced meanwhile: every task, the events and the page's own marks. */
export async function traceWhile(
  browser: Browser,
  page: Page,
  work: () => Promise<void>,
): Promise<TraceEvent[]> {
  await browser.startTracing(page, {
    categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'blink.user_timing'],
  });
  let trace: Buffer;
  try {
    await work();
  } finally {
    trace = await browser.stopTracing();
  }
  return (JSON.parse(trace.toString()) as { traceEvents: TraceEvent[] }).traceEvents;
}
