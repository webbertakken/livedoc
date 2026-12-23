import { describe, expect, it } from 'vitest';
import { longestMainThreadTaskCpuMs } from './main-thread-cpu';

const thread = (tid: number, name: string) => ({
  name: 'thread_name',
  ph: 'M',
  pid: 1,
  tid,
  args: { name },
});
const task = (tid: number, dur: number, tdur?: number) => ({
  name: 'RunTask',
  ph: 'X',
  pid: 1,
  tid,
  dur,
  ...(tdur === undefined ? {} : { tdur }),
});

describe('longestMainThreadTaskCpuMs', () => {
  it('reads the CPU a task used, not how long it waited for the machine', () => {
    const events = [thread(1, 'CrRendererMain'), task(1, 900_000, 40_000), task(1, 70_000, 60_000)];

    expect(longestMainThreadTaskCpuMs(events)).toBe(60);
  });

  it('leaves the Worker out', () => {
    const events = [
      thread(1, 'CrRendererMain'),
      thread(2, 'DedicatedWorker thread'),
      task(1, 10_000, 10_000),
      task(2, 800_000, 800_000),
    ];

    expect(longestMainThreadTaskCpuMs(events)).toBe(10);
  });

  it('refuses a trace that says nothing of CPU time, rather than call it fast', () => {
    const events = [thread(1, 'CrRendererMain'), task(1, 900_000)];

    expect(() => longestMainThreadTaskCpuMs(events)).toThrow(/no main-thread task/);
    expect(() => longestMainThreadTaskCpuMs([])).toThrow(/no main-thread task/);
  });
});
