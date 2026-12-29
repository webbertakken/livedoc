// The canvas performance budget (docs/specs/008-canvas/canvas-performance.md "The budget"), as rules
// over what the probe measures, and the report it renders. Pure: the probe measures, this judges.

// docs/specs/008-canvas/canvas-performance.md.
export const LONG_TASK_MS = 50;
const DRAG_MEDIAN_FRAME_MS = 33;
const SELECT_TASK_MS = 100;
const OPEN_INTERACTIVE_MS = 3000;
// docs/specs/008-canvas/canvas-performance.md D66.
const IDLE_WORK_MS = 5;

export type Gesture =
  | 'open'
  | 'idle'
  | 'pan'
  | 'zoom'
  | 'select'
  | 'drag'
  | 'deselect'
  | 'marquee'
  | 'stroke'
  | 'hover';

export type Measurement = {
  tab: 'whiteboard' | 'diagram';
  zoom: 'fit' | '100%';
  gesture: Gesture;
  longestTaskMs: number;
  medianFrameMs?: number;
  idleWorkMs?: number;
  openMs?: number;
};

type BudgetRow = Measurement & { rule: string; measured: string; pass: boolean };

type Metric = 'longestTaskMs' | 'medianFrameMs' | 'idleWorkMs' | 'openMs';
type Limit = { metric: Metric; max: number; label: string };

const task = (max: number): Limit => ({ metric: 'longestTaskMs', max, label: 'longest task' });
const RULES: Record<Gesture, Limit[]> = {
  open: [{ metric: 'openMs', max: OPEN_INTERACTIVE_MS, label: 'interactive' }],
  idle: [{ metric: 'idleWorkMs', max: IDLE_WORK_MS, label: 'main-thread work' }],
  pan: [task(LONG_TASK_MS)],
  zoom: [task(LONG_TASK_MS)],
  marquee: [task(LONG_TASK_MS)],
  stroke: [task(LONG_TASK_MS)],
  hover: [task(LONG_TASK_MS)],
  drag: [
    task(LONG_TASK_MS),
    { metric: 'medianFrameMs', max: DRAG_MEDIAN_FRAME_MS, label: 'median frame' },
  ],
  select: [task(SELECT_TASK_MS)],
  deselect: [task(SELECT_TASK_MS)],
};

/** What a measurement read against one limit, or null when it was too short to be reported. */
export type Reading = Limit & { value: number | null };

// Rounded up, so a value over its ceiling never reads as equal to it.
// A task length of 0 means the page reported no task of 50 ms or more (the browser reports none
// shorter), so all that is known is that it is under 50 ms.
export function readingsOf(measurement: Measurement): Reading[] {
  return RULES[measurement.gesture].map((limit) => {
    const value = measurement[limit.metric];
    if (value === undefined) throw new Error(`MissingMetric: ${measurement.gesture}`);
    return {
      ...limit,
      value: limit.metric === 'longestTaskMs' && value === 0 ? null : Math.ceil(value),
    };
  });
}

export function evaluateBudget(measurements: readonly Measurement[]): BudgetRow[] {
  return measurements.map((m) => {
    const readings = readingsOf(m);
    return {
      ...m,
      rule: readings.map(({ label, max }) => `${label} ≤ ${max} ms`).join(', '),
      measured: readings
        .map(({ value }) => (value === null ? `< ${LONG_TASK_MS} ms` : `${value} ms`))
        .join(', '),
      pass: readings.every(({ value, max }) => value === null || value <= max),
    };
  });
}

export function budgetTable(rows: readonly BudgetRow[]): string {
  return [
    '| Tab | Zoom | Gesture | Rule | Measured | Verdict |',
    '| --- | --- | --- | --- | --- | --- |',
    ...rows.map(
      (r) =>
        `| ${r.tab} | ${r.zoom} | ${r.gesture} | ${r.rule} | ${r.measured} | ${r.pass ? 'pass' : '**fail**'} |`,
    ),
  ].join('\n');
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

// One row from repeated runs of the same gesture: each metric the median of the runs, since a single
// run of a gesture can read two to five times another (docs/specs/008-canvas/canvas-performance.md).
export function medianOfRuns(runs: readonly Measurement[]): Measurement {
  const [first] = runs;
  if (!first) throw new Error('NoRuns');
  if (runs.some((r) => r.tab !== first.tab || r.zoom !== first.zoom || r.gesture !== first.gesture))
    throw new Error('MixedRuns');
  const metric = (key: 'medianFrameMs' | 'idleWorkMs' | 'openMs') => {
    const values = runs.map((r) => r[key]).filter((v): v is number => v !== undefined);
    return values.length ? { [key]: median(values) } : {};
  };
  return {
    tab: first.tab,
    zoom: first.zoom,
    gesture: first.gesture,
    longestTaskMs: median(runs.map((r) => r.longestTaskMs)),
    ...metric('medianFrameMs'),
    ...metric('idleWorkMs'),
    ...metric('openMs'),
  };
}
