import { TELEMETRY_TYPE_PATTERN } from '@livedoc/api-schema';
import { describe, expect, it } from 'vitest';
import { COMPUTED_EMITTERS } from './computed-emitters';
import { everyEvent, reflexEvents } from './every-event';

// What Reflex may be told of our events (docs/specs/017-telemetry/reflex.md "Events"). It refuses a whole message for one
// word that it was not handed, so every value that a page can send has to be in the list.

const EVENTS = everyEvent();
const WORDS = reflexEvents(EVENTS);
const lists = Object.values(WORDS).flatMap((actions) => Object.values(actions));

describe('the events that Reflex is told', () => {
  it('are all that the pages send', () => {
    expect(WORDS['Element']!['Added']).toEqual(expect.arrayContaining(['Square', 'StatRow']));
    expect(WORDS['Theme']!['Changed']).toContain('Custom');
    expect(WORDS['Help']!['View']).toContain('privacy-policy');
    expect(WORDS['Error']!['Api']).toContain('Http500.SaveTab');
    expect(WORDS['Timing']!['Measured']!.length).toBeGreaterThan(20);
  });

  it('are all that the Workers count themselves', () => {
    expect(WORDS['Email']!['Sent']!.length).toBeGreaterThan(3);
    expect(WORDS['Mcp']!['Used']).toContain('CreateDocument');
    expect(WORDS['Error']!['Api']).toEqual(
      expect.arrayContaining([
        'Http429.SendEmail',
        'Http503.UpdateDocument',
        'Internal.ReadDocument',
      ]),
    );
  });

  it('are none that Reflex is told in another way', () => {
    // A run of the CLI, a page of a visit, and an error of the api itself.
    expect(WORDS['Cli']).toBeUndefined();
    expect(WORDS['Page']).toBeUndefined();
    expect(WORDS['Error']!['Api']).not.toContain('Internal.Get.Documents');
  });

  it('stay within what Reflex takes: 5,000 types of one action, and 1 MB in all', () => {
    expect(Math.max(...lists.map((types) => types.length))).toBeLessThan(5_000);
    expect(JSON.stringify(WORDS).length).toBeLessThan(700_000);
  });

  it('each have a type that is a short token', () => {
    expect(lists.flat().filter((type) => !TELEMETRY_TYPE_PATTERN.test(type))).toEqual([]);
  });

  // An open list holds samples, so Reflex would refuse whatever it lacks.
  it('come from closed lists, but for what reflexEvent leaves out', () => {
    const open = Object.entries(COMPUTED_EMITTERS)
      .filter(
        ([site, { open }]) =>
          open && /^(?:apps\/(?:live|help|marketing|api|mcp)|packages)\//.test(site),
      )
      .map(([site]) => site);

    expect(open).toEqual([
      'apps/api/src/request-failure.ts Error·Api',
      'packages/telemetry-client/src/index.ts Error·Client',
      'packages/ui/src/PageViewTracker.tsx Page·View',
      'apps/live/components/providers/ErrorTelemetryBoot.tsx Error·Api',
    ]);
  });
});
