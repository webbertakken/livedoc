import { describe, expect, it } from 'vitest';
import { cliWords } from '@livedoc/agent-verbs/reflex-words';
import { reflexEvents, type ReflexTypes } from './every-event';
import { CLI_COMMANDS_STACK, PAGE_VIEWS_BY_APP } from './metric-catalogue';
import { wordsOfVisits } from './reflex-pages';
import { reflexNames, type ReflexNames } from './reflex-names';

// What Reflex calls our events (docs/specs/017-telemetry/reflex.md "The names").

const WORDS: ReflexTypes = {
  ...reflexEvents(),
  ...wordsOfVisits().events,
  ...cliWords().events,
};
const { names, groups } = reflexNames(WORDS);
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
    expect(new Set(groups.map(({ name }) => name)).size).toBe(groups.length);
    expect(names.length).toBeLessThan(5_000);
    expect(names.filter(({ means }) => means.length === 0 || means.length > 400)).toEqual([]);
    expect(JSON.stringify({ names, groups }).length).toBeLessThan(1_000_000);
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
    expect(groups[0]).toMatchObject({ name: 'All Visitors' });
  });

  it('hold only names that are there, and total only what they hold', () => {
    for (const { holds, total = [] } of groups) {
      expect(holds.filter((name) => !named(name))).toEqual([]);
      expect(total.filter((name) => !holds.includes(name))).toEqual([]);
    }
  });
});
