// A run of the probe as a round of measurements for Reflex (docs/specs/008-canvas/canvas-performance.md
// "Over time"). Pure: the probe writes it down, and scripts/tell-reflex-of-round.mjs sends it.
import { LONG_TASK_MS, readingsOf, type Gesture, type Measurement, type Reading } from './budget';
import { REFERENCE_BENCH_MS } from './calibrate';

type RoundMeasurement = {
  group: string;
  name: string;
  means: string;
  unit: 'ms';
  atMost: number;
  how: string;
} & ({ is: number } | { under: number });

type Round = { speed: number; measurements: RoundMeasurement[] };

const HOW = 'pnpm --filter @livedoc/live perf:canvas';

// Reflex knows a measurement by its group and its name: a new word here starts a new history.
const GROUPS: Record<Gesture, { group: string; while: string }> = {
  open: { group: 'Opening a board', while: 'a board opens' },
  idle: { group: 'At rest', while: 'nobody touches the board' },
  select: { group: 'Selecting a shape', while: 'a shape is selected' },
  drag: { group: 'Dragging a shape', while: 'a shape is dragged' },
  deselect: { group: 'Deselecting', while: 'the selection is let go' },
  marquee: { group: 'Drawing a marquee', while: 'a marquee is drawn' },
  stroke: { group: 'Drawing with the pencil', while: 'a stroke is drawn' },
  hover: { group: 'Hovering', while: 'the pointer moves over the board' },
  pan: { group: 'Panning', while: 'the board is panned' },
  zoom: { group: 'Zooming', while: 'the board is zoomed' },
};
const TABS: Record<Measurement['tab'], string> = { whiteboard: 'Whiteboard', diagram: 'Diagram' };
const ZOOMS: Record<Measurement['zoom'], string> = { fit: ', whole board', '100%': ' at 100%' };

const MEANINGS: Record<Reading['metric'], (moment: string) => string> = {
  longestTaskMs: (moment) => `The longest the page stands still while ${moment}.`,
  medianFrameMs: (moment) => `How long the middle frame takes while ${moment}.`,
  idleWorkMs: (moment) => `How much the main thread works while ${moment}.`,
  openMs: () => 'How long it takes until the board answers, once its data arrived.',
};

function toldOf(measurement: Measurement, { metric, max, value }: Reading): RoundMeasurement {
  const { group, while: moment } = GROUPS[measurement.gesture];
  const board = TABS[measurement.tab] + ZOOMS[measurement.zoom];
  return {
    group,
    name: metric === 'medianFrameMs' ? `${board}, each frame` : board,
    means: MEANINGS[metric](moment),
    ...(value === null ? { under: LONG_TASK_MS } : { is: value }),
    unit: 'ms',
    atMost: max,
    how: HOW,
  };
}

export function budgetRound(measurements: readonly Measurement[], benchMs: number): Round {
  return {
    speed: Number((REFERENCE_BENCH_MS / benchMs).toFixed(2)),
    measurements: measurements.flatMap((m) => readingsOf(m).map((reading) => toldOf(m, reading))),
  };
}
