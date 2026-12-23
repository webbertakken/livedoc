import { describe, expect, it } from 'vitest';
import { isKeystroke, longestMainThreadTaskCpuMs, type TraceEvent } from './main-thread-cpu';

const PAGE = 1;
const WORKER = 2;

const thread = (tid: number, name: string): TraceEvent => ({
  name: 'thread_name',
  ph: 'M',
  pid: 1,
  tid,
  args: { name },
});
const task = (tid: number, ts: number, dur: number, tdur?: number): TraceEvent => ({
  name: 'RunTask',
  ph: 'X',
  pid: 1,
  tid,
  ts,
  dur,
  ...(tdur === undefined ? {} : { tdur }),
});
const key = (ts: number, type = 'keydown'): TraceEvent => ({
  name: 'EventDispatch',
  ph: 'X',
  pid: 1,
  tid: PAGE,
  ts,
  args: { data: { type } },
});
const threads = [thread(PAGE, 'CrRendererMain'), thread(WORKER, 'DedicatedWorker thread')];

describe('longestMainThreadTaskCpuMs', () => {
  it('reads the CPU a task used, not how long it waited for the machine', () => {
    const events = [
      ...threads,
      task(PAGE, 0, 900_000, 40_000),
      task(PAGE, 900_000, 70_000, 60_000),
    ];

    expect(longestMainThreadTaskCpuMs(events)).toBe(60);
  });

  it('leaves the Worker out', () => {
    const events = [...threads, task(PAGE, 0, 10_000, 10_000), task(WORKER, 0, 800_000, 800_000)];

    expect(longestMainThreadTaskCpuMs(events)).toBe(10);
  });

  it('counts only the tasks in which the named event happened', () => {
    const events = [
      ...threads,
      task(PAGE, 0, 30_000, 30_000),
      key(10_000),
      task(PAGE, 50_000, 500_000, 500_000),
      key(60_000, 'pointermove'),
    ];

    expect(longestMainThreadTaskCpuMs(events, isKeystroke)).toBe(30);
  });

  it('refuses a trace that measured nothing, rather than call it fast', () => {
    const nothing = /no such main-thread task/;

    expect(() => longestMainThreadTaskCpuMs([])).toThrow(nothing);
    expect(() => longestMainThreadTaskCpuMs([...threads, task(PAGE, 0, 900_000)])).toThrow(nothing);
    expect(() =>
      longestMainThreadTaskCpuMs([...threads, task(PAGE, 0, 10_000, 10_000)], isKeystroke),
    ).toThrow(nothing);
  });
});
