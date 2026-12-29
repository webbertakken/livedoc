// The steps that Reflex shows in order (docs/specs/017-telemetry/reflex.md "The steps"): those of the Diagram tour and of
// the landing funnel, read off the lists that the dashboard draws both from.

import { CTA_SURFACES, ctaSourcesOf, ctaSurfaceOfPath, type CtaSurface } from '@livedoc/api-schema';
import { FUNNEL_STEPS, type FunnelCounts } from './cta-funnel';
import type { ReflexTypes } from './every-event';
import { eventExplanation } from './event-explanation';
import type { Group, Name, Told } from './reflex-names';
import { TOUR_STEP_TYPES, TOUR_STEPS_SUBTITLE, tourStepLabel } from './tour-steps';

type Steps = { readonly names: readonly Name[]; readonly group: Group };

/** Its number counts those who came to the first step, for all steps together would count one person several times. */
const inOrder = (name: string, means: string, names: readonly Name[]): Steps => ({
  names,
  group: {
    name,
    means,
    holds: names.map((step) => step.name),
    total: names.slice(0, 1).map((step) => step.name),
    inOrder: true,
  },
});

const tour = (): Steps =>
  inOrder(
    'The Diagram Tour, Step by Step',
    `${TOUR_STEPS_SUBTITLE}.`,
    TOUR_STEP_TYPES.map((type) => ({
      events: [['UI', 'View', type]],
      name: `Diagram Tour: ${tourStepLabel(type)}`,
      means: eventExplanation('UI', 'View', type),
      more: 'good',
    })),
  );

type Funnel = {
  readonly name: string;
  readonly place: string;
  readonly from: string;
  readonly events: Readonly<Record<keyof FunnelCounts, readonly Told[]>>;
};

function funnel({ name, place, from, events }: Funnel): Steps {
  const step = (key: keyof FunnelCounts, means: string): Name => ({
    events: events[key],
    name: `${place}: ${FUNNEL_STEPS[key]}`,
    means,
    more: 'good',
  });
  return inOrder(
    name,
    `How many views of ${from} led to the editor, and how many of those to a document. Each step is counted by itself and never linked to a person.`,
    [
      step('views', `Someone saw ${from}.`),
      step('arrived', `Someone followed a button on ${from} and reached the New Document page.`),
      step('created', `Someone who came by a button on ${from} went on to create a document.`),
    ],
  );
}

const viewsOf = (words: ReflexTypes, surfaces: readonly CtaSurface[]): readonly Told[] =>
  (words['visit']?.['page'] ?? [])
    .filter((page) => surfaces.some((surface) => surface === ctaSurfaceOfPath(page)))
    .map((page) => ['visit', 'page', page]);

const ofLandingPage = (action: string): readonly Told[] =>
  ctaSourcesOf('Home').map((source) => ['Cta', action, source]);

/** Everything whose steps follow on each other, with a name for each step. */
export const reflexSteps = (words: ReflexTypes): readonly Steps[] => [
  tour(),
  funnel({
    name: 'From a Public Page to a Document',
    place: 'Public Pages',
    from: 'a public page',
    events: {
      views: viewsOf(words, CTA_SURFACES),
      arrived: [['Cta', 'Opened']],
      created: [['Cta', 'Created']],
    },
  }),
  funnel({
    name: 'From the Landing Page to a Document',
    place: 'Landing Page',
    from: 'the landing page',
    events: {
      views: viewsOf(words, ['Home']),
      arrived: ofLandingPage('Opened'),
      created: ofLandingPage('Created'),
    },
  }),
];
