import { cliWords } from '@livedoc/agent-verbs/reflex-words';
import {
  ALL_TIMING_TYPES,
  CTA_SOURCES,
  ctaSurfaceOfPath,
  TIMING_METRICS,
  WEB_VITAL_THRESHOLDS,
} from '@livedoc/api-schema';
import { ROOM, SCHEDULE, workerWords } from '@livedoc/worker-reflex/words';
import { describe, expect, it } from 'vitest';
import { eventExplanation } from './event-explanation';
import { reflexEvents, type ReflexTypes } from './every-event';
import { CLI_COMMANDS_STACK, PAGE_VIEWS_BY_APP } from './metric-catalogue';
import { wordsOfVisits } from './reflex-pages';
import { reflexNames, type ReflexNames } from './reflex-names';
import { TOUR_STEP_TYPES } from './tour-steps';

// What Reflex calls our events (docs/specs/017-telemetry/reflex.md "The names").

const WORDS: ReflexTypes = {
  ...reflexEvents(),
  ...wordsOfVisits().events,
  ...cliWords().events,
};
const { names, groups, timings, steps, changesAt } = reflexNames(WORDS);
const named = (name: string) => names.find((one) => one.name === name);
const isTold = ([category, action, type]: ReflexNames['names'][number]['events'][number]) =>
  type === undefined
    ? WORDS[category]?.[action] !== undefined
    : WORDS[category]?.[action]?.includes(type);

describe('the names that Reflex gives our events', () => {
  it('are those of the charts, with their sentence and whether more is good', () => {
    expect(named('Documents Created')).toMatchObject({ more: 'good' });
    expect(named('Server Faults')).toMatchObject({ more: 'bad' });
    expect(named('Server Faults')!.events).toContainEqual(['Error', 'Api', 'Http500.SaveTab']);
    expect(named('Notes Deleted')).toEqual({
      events: [['Note', 'Deleted', 'Plain']],
      name: 'Notes Deleted',
      means: 'A note cleared from an element.',
    });
  });

  it('are those of one event where it has a sentence of its own', () => {
    expect(named('Draw · Changed · Pen Width')).toEqual({
      events: [['Draw', 'Changed', 'PenWidth']],
      name: 'Draw · Changed · Pen Width',
      means: "Someone changed the width of one of a whiteboard's pens.",
    });
  });

  it('are one for each type where the types are too many to name', () => {
    expect(named('Element · Added · [type]')).toEqual({
      events: [['Element', 'Added']],
      name: 'Element · Added · [type]',
      means: 'Someone added a [type] to the canvas.',
    });
  });

  it('leave no event without one', () => {
    const covered = new Set(names.flatMap(({ events }) => events.map((event) => event.join('|'))));
    const without = Object.entries(WORDS).flatMap(([category, actions]) =>
      Object.entries(actions).flatMap(([action, types]) =>
        covered.has(`${category}|${action}`)
          ? []
          : types.filter((type) => !covered.has(`${category}|${action}|${type}`)),
      ),
    );

    expect(without).toEqual([]);
  });

  it('name nothing that Reflex is not told, which it would refuse', () => {
    expect(names.flatMap(({ events }) => events).filter((event) => !isTold(event))).toEqual([]);
    expect(names.filter(({ events }) => events.length === 0)).toEqual([]);
  });

  it('are each used once, and stay within what Reflex takes', () => {
    expect(new Set(names.map(({ name }) => name)).size).toBe(names.length);
    const withPages = [...groups, ...timings];
    expect(new Set(withPages.map(({ name }) => name)).size).toBe(withPages.length);
    expect(names.length).toBeLessThan(5_000);
    expect(
      [...names, ...withPages].filter(({ means }) => means.length === 0 || means.length > 400),
    ).toEqual([]);
    expect(JSON.stringify({ names, groups, timings }).length).toBeLessThan(1_000_000);
  });
});

describe('the groups that Reflex shows', () => {
  it('are the chart stacks, whose headline is the total', () => {
    const exceptions = groups.find(({ name }) => name === 'Exceptions')!;

    expect(exceptions.holds).toContain('Refusals');
    expect(exceptions.total).toEqual(['Server Faults', 'Client Exceptions']);
  });

  it('have the runs of the CLI, which our own count tells in other words', () => {
    const runs = groups.find(({ name }) => name === CLI_COMMANDS_STACK.title)!;

    expect(runs.holds).toEqual(['CLI Runs That Went Well', 'CLI Runs That Failed']);
    expect(named('livedoc [type]')).toMatchObject({ events: [['run', 'command']] });
  });

  it('have the pages of a visit, which our own count tells as page views', () => {
    const pages = groups.find(({ name }) => name === PAGE_VIEWS_BY_APP.title)!;

    expect(pages.holds).toHaveLength(PAGE_VIEWS_BY_APP.members.length);
    expect(named('Page · View · [type]')).toMatchObject({ events: [['visit', 'page']] });
    expect(named('Visits to [type]')).toMatchObject({ events: [['visit', 'part']] });
  });

  it('begin as the dashboard does', () => {
    expect(groups[0]).toMatchObject({ name: 'All Visitors', called: ['visitor', 'visitors'] });
  });

  it('hold only names that are there, and total only what they hold', () => {
    for (const { holds, total = [] } of groups) {
      expect(holds.filter((name) => !named(name))).toEqual([]);
      expect(total.filter((name) => !holds.includes(name))).toEqual([]);
    }
  });
});

describe('the steps that Reflex shows in order', () => {
  const inOrder = groups.filter((group) => group.inOrder);
  const eventsOfSteps = ({ holds }: (typeof groups)[number]) =>
    holds.map((name) => named(name)!.events);

  it('are the tour and the landing funnel, for all public pages and for the landing page', () => {
    expect(inOrder.map(({ name }) => name)).toEqual([
      'Steps of the Diagram Tour',
      'From a Public Page to a Document',
      'From the Landing Page to a Document',
    ]);
  });

  it('are called apart, by what somebody did', () => {
    expect(inOrder[1]!.holds).toEqual([
      'Public page views',
      'Reached the editor from a public page',
      'Created a document from a public page',
    ]);
    expect(inOrder[2]!.holds).toEqual([
      'Landing page views',
      'Reached the editor from the landing page',
      'Created a document from the landing page',
    ]);
  });

  // Reflex lists the names of groups and timings in one sentence, with commas between them.
  it('have no comma in what a sentence lists them by', () => {
    expect([...inOrder, ...timings].filter(({ name }) => name.includes(','))).toEqual([]);
  });

  it('count those who came to the first one', () => {
    for (const { holds, total } of inOrder) expect(total).toEqual([holds[0]]);
  });

  it('follow the tour as the dashboard does', () => {
    const [tour] = inOrder;

    expect(eventsOfSteps(tour!)).toEqual(TOUR_STEP_TYPES.map((type) => [['UI', 'View', type]]));
    expect(tour!.holds.slice(0, 2)).toEqual([
      'Diagram Tour: Palette',
      'Diagram Tour: Selection Modes',
    ]);
    expect(named('Diagram Tour: Palette')!.means).toBe(
      eventExplanation('UI', 'View', 'TourStepPalette'),
    );
  });

  it('lead from a view of a public page to the editor and to a document', () => {
    const [viewed, arrived, created] = eventsOfSteps(inOrder[1]!);

    expect(viewed).toEqual(
      WORDS['visit']!['page']!.filter((page) => ctaSurfaceOfPath(page) !== null).map((page) => [
        'visit',
        'page',
        page,
      ]),
    );
    expect(arrived).toEqual([['Cta', 'Opened']]);
    expect(created).toEqual([['Cta', 'Created']]);
  });

  it('count for the landing page only what began there', () => {
    const [viewed, arrived, created] = eventsOfSteps(inOrder[2]!);

    expect(viewed).toContainEqual(['visit', 'page', '/about']);
    expect(viewed).not.toContainEqual(['visit', 'page', '/about/faq']);
    expect(arrived).toEqual(CTA_SOURCES.Home.map((slot) => ['Cta', 'Opened', `Home.${slot}`]));
    expect(created).toEqual(CTA_SOURCES.Home.map((slot) => ['Cta', 'Created', `Home.${slot}`]));
  });
});

describe('the places in which something goes wrong', () => {
  it('have a name where no request belongs to them, and say so', () => {
    expect(steps.flatMap((one) => one.steps)).toEqual([SCHEDULE, ROOM]);
    expect(steps.every(({ outsideRuns }) => outsideRuns)).toBe(true);
    expect(workerWords(wordsOfVisits()).steps).toEqual(expect.arrayContaining([SCHEDULE, ROOM]));
  });

  it('lead to what changed between two versions', () => {
    expect(changesAt).toMatch(/^https:\/\/\S+\{from\}\.\.\.\{to\}$/);
  });
});

describe('the timings that Reflex tells', () => {
  const timing = (name: string) => timings.find((one) => one.name === name)!;

  it('have every timing event in one range, so that a new one is not missed', () => {
    const inRanges = timings.flatMap(({ ranges }) => ranges.flatMap(({ events }) => events));

    expect(timings).toHaveLength(TIMING_METRICS.size);
    expect(inRanges.map(([, , type]) => type).toSorted()).toEqual(ALL_TIMING_TYPES.toSorted());
    expect(inRanges.filter((event) => !isTold(event))).toEqual([]);
  });

  it('say from where to where, on the scale of the dashboard', () => {
    const opening = timing('Opening a document');

    expect(opening.means).toMatch(/^From .* until .*\.$/);
    expect(opening.unit).toBe('ms');
    expect(opening.ranges[0]).toEqual({
      events: [['Timing', 'Measured', 'DocumentLoad.Under100ms']],
      upTo: 100,
    });
    expect(opening.ranges.at(-1)).toEqual({
      events: [['Timing', 'Measured', 'DocumentLoad.Over30000ms']],
    });
  });

  it('are good or poor only where we have a threshold', () => {
    expect(timing('Opening a document')).not.toHaveProperty('good');
    expect(timing('Opening a page of the help centre')).toMatchObject(WEB_VITAL_THRESHOLDS.Lcp);
    expect(timing('Pressing something in the app')).toMatchObject(WEB_VITAL_THRESHOLDS.Inp);
  });

  it('have no unit where it is how far a page jumped', () => {
    const jumping = timing('How far pages of the public site jump');

    expect(jumping).toMatchObject(WEB_VITAL_THRESHOLDS.Cls);
    expect(jumping).not.toHaveProperty('unit');
    expect(jumping.ranges.map(({ upTo }) => upTo)).toEqual([0.01, 0.05, 0.1, 0.25, 0.5, undefined]);
  });
});
