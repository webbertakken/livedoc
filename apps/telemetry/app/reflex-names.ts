// What Reflex calls our events (docs/specs/017-telemetry/reflex.md "The names"): the charts of this dashboard with their
// titles and sentences, its stacks as groups, its steps in order and its timings. A chart that is added or reworded here is so there as well.

import { NO_TYPE } from '@livedoc/api-schema';
import { PLACE_NAMES } from '@livedoc/worker-reflex/words';
import type { ReflexTypes } from './every-event';
import { GROUPS } from './dashboard-groups';
import { eventExplanation } from './event-explanation';
import { EXACT } from './event-explanations';
import { eventLabel } from './event-vocab';
import * as CATALOGUE from './metric-catalogue';
import { isStack, matches, type Metric, type MetricStack } from './metric-series';
import { reflexSteps } from './reflex-steps';
import { reflexTimings, type Timing } from './reflex-timings';

/** Reflex puts each type of an event in its place. */
const EACH_TYPE = '[type]';

export type Told = readonly [category: string, action: string, type?: string];
export type Name = {
  readonly events: readonly Told[];
  readonly name: string;
  readonly means: string;
  readonly more?: 'good' | 'bad';
};
export type Group = {
  readonly name: string;
  readonly means: string;
  readonly holds: readonly string[];
  readonly total?: readonly string[];
  /** Whether each of its names follows on the one before it. */
  readonly inOrder?: boolean;
  /** What its number counts, for one and for more. */
  readonly called?: readonly [one: string, more: string];
};
export type ReflexNames = {
  readonly names: readonly Name[];
  readonly groups: readonly Group[];
  readonly timings: readonly Timing[];
  readonly steps: typeof PLACE_NAMES;
  /** Where anybody sees what changed between two versions, which are commits here. */
  readonly changesAt: string;
};

const ofOurs = (type: string): string | null => (type === NO_TYPE ? null : type);

/** What the dashboard calls an event anywhere: "Draw · Changed · Pen Width". */
const labelOf = (category: string, action: string, type: string | null): string =>
  `${category} · ${eventLabel({ action, type })}`;

const isChart = (one: unknown): one is Metric =>
  typeof one === 'object' && one !== null && 'category' in one && 'title' in one;
const isAStack = (one: unknown): one is MetricStack =>
  typeof one === 'object' && one !== null && 'stack' in one;

/** The dashboard's own order first, then the stacks that only a deeper tab has. */
const stacks = (): readonly MetricStack[] => [
  ...new Set([
    ...GROUPS.flatMap(({ metrics }) => metrics.filter(isStack)),
    ...Object.values(CATALOGUE).filter(isAStack),
  ]),
];

const charts = (): readonly Metric[] => [
  ...new Set([
    ...Object.values(CATALOGUE).filter(isChart),
    ...stacks().flatMap(({ members }) => members),
  ]),
];

/** The events of a chart: an action as a whole where the chart counts all of it. */
const eventsOf = (chart: Metric, words: ReflexTypes): readonly Told[] =>
  Object.entries(words[chart.category] ?? {}).flatMap(([action, types]): readonly Told[] => {
    const counted = types.filter((type) => matches(chart, chart.category, action, ofOurs(type)));
    return counted.length === types.length && counted.length > 1
      ? [[chart.category, action]]
      : counted.map((type) => [chart.category, action, type] as const);
  });

function nameOfChart(chart: Metric, words: ReflexTypes): Name {
  const { category, action, type = null, title, blurb, rising = 'good' } = chart;
  return {
    events: eventsOf(chart, words),
    name: title,
    means: blurb ?? eventExplanation(category, action, type),
    ...(rising === 'neutral' ? {} : { more: rising }),
  };
}

/** Those of single events: one for each with a sentence of its own, and one with a blank for all others. */
function namesOfEvents(words: ReflexTypes, isNamed: (event: Told) => boolean): readonly Name[] {
  return Object.entries(words).flatMap(([category, actions]) =>
    Object.entries(actions).flatMap(([action, types]): readonly Name[] => {
      const nameOf = (told: Told, type: string | null): Name => ({
        events: [told],
        name: labelOf(category, action, type),
        means: eventExplanation(category, action, type),
      });
      const hasItsOwn = (type: string): boolean =>
        type === NO_TYPE || EXACT[`${category}|${action}|${type}`] !== undefined;
      const own = types
        .filter((type) => hasItsOwn(type) && !isNamed([category, action, type]))
        .map((type) => nameOf([category, action, type], ofOurs(type)));
      return types.every(hasItsOwn) ? own : [...own, nameOf([category, action], EACH_TYPE)];
    }),
  );
}

function groupOf(
  { title, blurb, members, headline, counts }: MetricStack,
  names: ReadonlySet<string>,
): Group {
  const titlesOf = (all: readonly Metric[]) =>
    all.map((one) => one.title).filter((one) => names.has(one));
  const total = headline === undefined ? [] : titlesOf([headline].flat());
  return {
    name: title,
    means: blurb,
    holds: titlesOf(members),
    ...(total.length > 0 ? { total } : {}),
    ...(counts === undefined ? {} : { called: counts }),
  };
}

/** A run of the CLI is told by the package itself, in words of its own (docs/specs/017-telemetry/reflex.md "The CLI"). */
const RUNS: readonly Name[] = [
  {
    events: [['run', 'end', 'well']],
    name: 'CLI Runs That Went Well',
    means: 'A livedoc command that did what it was asked.',
    more: 'good',
  },
  {
    events: [['run', 'end', 'badly']],
    name: 'CLI Runs That Failed',
    means: 'A livedoc command that ended with an error, a mistyped one among them.',
    more: 'bad',
  },
];
const EACH_COMMAND: Name = {
  events: [['run', 'command']],
  name: `livedoc ${EACH_TYPE}`,
  means: `Someone ran livedoc ${EACH_TYPE}.`,
};
const EACH_PART: Name = {
  events: [['visit', 'part']],
  name: `Visits to ${EACH_TYPE}`,
  means: `Someone saw ${EACH_TYPE} or a page below it. Counted once in a visit.`,
};
const GROUP_OF_RUNS: Group = {
  name: CATALOGUE.CLI_COMMANDS_STACK.title,
  means:
    'How runs of the livedoc command ended, for whoever said yes to telling it, and in pipelines.',
  holds: RUNS.map(({ name }) => name),
};

/** A page that a visit saw is a page view in our own count. */
const asPageViews = ({ visit, ...ours }: ReflexTypes): ReflexTypes => ({
  ...ours,
  Page: { View: visit?.['page'] ?? [] },
});
const asVisits = (name: Name): Name => ({
  ...name,
  events: name.events.map(([category, action, ...type]): Told =>
    category === 'Page' ? ['visit', 'page', ...type] : [category, action, ...type],
  ),
});

/** What to call all that Reflex is told of our events (every-event.ts), of visits (reflex-pages.ts) and of the CLI's runs. */
export function reflexNames({ run: _run, ...told }: ReflexTypes): ReflexNames {
  const words = asPageViews(told);
  const ofCharts = charts()
    .map((chart) => nameOfChart(chart, words))
    // A run of the CLI and a crash of the api are told in another way.
    .filter(({ events }) => events.length > 0);
  const steps = reflexSteps(told);
  const ofSteps = steps.flatMap((one) => one.names);
  const alone = new Set(
    [...ofCharts, ...ofSteps]
      .filter(({ events }) => events.length === 1)
      .map(({ events }) => events[0]!.join('|')),
  );
  const names = [
    ...ofCharts,
    ...ofSteps,
    ...RUNS,
    EACH_COMMAND,
    EACH_PART,
    ...namesOfEvents(words, (event) => alone.has(event.join('|'))),
  ].map(asVisits);
  const called = new Set(names.map(({ name }) => name));

  return {
    names,
    groups: [
      ...stacks()
        .map((stack) => groupOf(stack, called))
        .filter(({ holds }) => holds.length > 0),
      GROUP_OF_RUNS,
      ...steps.map(({ group }) => group),
    ],
    timings: reflexTimings(),
    steps: PLACE_NAMES,
    changesAt: 'https://github.com/webbertakken/livedoc/compare/{from}...{to}',
  };
}
