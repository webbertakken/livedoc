import type { Browser, Page } from '@playwright/test';

// The page's main thread timed by the CPU it used, not by the clock on the wall: a task that waits while the machine
// runs something else uses none, so a busy runner does not make the page look slow.

type TraceEvent = {
  name: string;
  ph: string;
  pid: number;
  tid: number;
  /** The CPU time the thread used, in microseconds. */
  tdur?: number;
  args?: { name?: string };
};

const threadOf = (e: TraceEvent) => `${e.pid}:${e.tid}`;

/** The longest task any page's main thread ran in the trace, in milliseconds of CPU time. */
export function longestMainThreadTaskCpuMs(events: readonly TraceEvent[]): number {
  const mainThreads = new Set(
    events
      .filter((e) => e.name === 'thread_name' && e.args?.name === 'CrRendererMain')
      .map(threadOf),
  );
  const tasks = events.filter(
    (e) => e.name === 'RunTask' && e.ph === 'X' && mainThreads.has(threadOf(e)),
  );
  if (!tasks.some((e) => e.tdur !== undefined))
    throw new Error('The trace holds no main-thread task with its CPU time.');
  return Math.max(...tasks.map((e) => e.tdur ?? 0)) / 1000;
}

/** Runs `work` and answers the longest main-thread task meanwhile, in milliseconds of CPU time. */
export async function longestTaskCpuWhile(
  browser: Browser,
  page: Page,
  work: () => Promise<void>,
): Promise<number> {
  await browser.startTracing(page, {
    categories: ['disabled-by-default-devtools.timeline'],
  });
  let trace: Buffer;
  try {
    await work();
  } finally {
    trace = await browser.stopTracing();
  }
  const { traceEvents } = JSON.parse(trace.toString()) as { traceEvents: TraceEvent[] };
  return longestMainThreadTaskCpuMs(traceEvents);
}
