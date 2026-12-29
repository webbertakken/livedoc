// Timings (docs/specs/017-telemetry/timing-telemetry.md): one chart per timing metric, counting every
// bucket it was measured in. The Timings tab reads each one as a distribution rather than a count.
// Part of the metric catalogue: import from ../metric-catalogue.

import {
  EDITOR_TIMING_METRICS,
  parseTimingType,
  WEB_VITAL_APPS,
  WEB_VITALS,
  webVitalMetric,
  type EditorTimingMetric,
  type PageViewApp,
  type WebVital,
} from '@livedoc/api-schema';
import type { Metric } from '../metric-series';

/** What somebody did while it was timed, and from where to where, for whoever does not know the metric. */
type Moment = { did: string; measured: string };

/**
 * A timing chart: its metric token beside the curated Metric the coverage tests read, and for a Web
 * Vital, which vital of which app. Reflex tells it by its moment (docs/specs/017-telemetry/reflex.md "The timings").
 */
export type TimingChart = Metric & {
  timing: string;
  moment: Moment;
  app?: string;
  vital?: WebVital;
};

type TimingCopy = { title: string; blurb: string; moment: Moment };

const timingChart = (timing: string, { title, blurb, moment }: TimingCopy): TimingChart => ({
  timing,
  moment,
  category: 'Timing',
  action: 'Measured',
  typeIn: (type) => parseTimingType(type)?.metric === timing,
  title,
  blurb,
  // More timings is more use, neither good nor bad news; the percentiles say how fast.
  rising: 'neutral',
});

const EDITOR_COPY: Record<EditorTimingMetric, TimingCopy> = {
  DocumentLoad: {
    title: 'Document Load',
    blurb:
      'Opening a document: from the page being asked for (including downloading the app on a fresh page) to the first frame with the document on screen.',
    moment: {
      did: 'Opening a document',
      measured:
        'From asking for it until the document is on screen, with the download of the app where the page is a fresh one.',
    },
  },
  TabLoad: {
    title: 'Tab Switch',
    blurb:
      'Switching to a tab whose content was not loaded yet: from fetching it to the first frame with it on screen.',
    moment: {
      did: 'Switching to a tab',
      measured: 'From fetching a tab that was not loaded yet until its content is on screen.',
    },
  },
  Save: {
    title: 'Save',
    blurb:
      'An autosave, from Saving to Saved. At most one per page per minute, so a long session does not dominate.',
    moment: {
      did: 'Saving a change',
      measured:
        'From the start of an autosave until all of it is saved. Timed at most once a minute on each page.',
    },
  },
  RoomConnect: {
    title: 'Live Connect',
    blurb:
      "Joining a document's live room: from the first connection attempt to other people's presence appearing.",
    moment: {
      did: 'Joining the others in a document',
      measured: 'From the first attempt to connect until it shows who else is there.',
    },
  },
  RoomReconnect: {
    title: 'Live Reconnect',
    blurb:
      'A live room that dropped by itself, from the drop to presence coming back: the outage a person felt.',
    moment: {
      did: 'Coming back after a lost connection',
      measured: 'From the drop until it shows again who else is there.',
    },
  },
  NewDocumentOpen: {
    title: 'New Document Open',
    blurb:
      'Making a document from the Explorer: from the click to the first frame with the new document on screen, ready to edit.',
    moment: {
      did: 'Making a document',
      measured:
        'From the click in the Explorer until the new document is on screen, ready to edit.',
    },
  },
};

export const EDITOR_TIMING_CHARTS: readonly TimingChart[] = EDITOR_TIMING_METRICS.map((m) =>
  timingChart(m, EDITOR_COPY[m]),
);

type VitalCopy = { name: string; what: string; momentOn: (place: string) => Moment };

const VITAL_COPY: Record<WebVital, VitalCopy> = {
  Lcp: {
    name: 'LCP',
    what: 'Largest Contentful Paint: how long the main content took to show',
    momentOn: (place) => ({
      did: `Opening a page of ${place}`,
      measured: 'From asking for the page until its largest part shows (LCP).',
    }),
  },
  Inp: {
    name: 'INP',
    what: 'Interaction to Next Paint: how quickly the page answered a click, tap or key',
    momentOn: (place) => ({
      did: `Pressing something in ${place}`,
      measured:
        'From a click, tap or key until the page shows its answer, for the slowest one on each page (INP).',
    }),
  },
  Cls: {
    name: 'CLS',
    what: 'Cumulative Layout Shift: how much the page jumped around while loading',
    momentOn: (place) => ({
      did: `How far pages of ${place} jump`,
      measured:
        'How much of a page moved by itself while it was open, as a score without a unit: 0 is not at all (CLS).',
    }),
  },
};

/** What each app is to somebody who does not know how the site is built. */
const PLACES: Record<PageViewApp, string> = {
  Marketing: 'the public site',
  Live: 'the app',
  Help: 'the help centre',
  Dashboard: 'the telemetry dashboard',
};

/** Every app's three Core Web Vitals, app by app; the tab groups them on `app`. */
export const WEB_VITAL_CHARTS: readonly TimingChart[] = WEB_VITAL_APPS.flatMap((app) =>
  WEB_VITALS.map((vital) => {
    const { name, what, momentOn } = VITAL_COPY[vital];
    return {
      ...timingChart(webVitalMetric(vital, app), {
        title: `${name} · ${app}`,
        blurb: `${what}, on ${app} pages.`,
        moment: momentOn(PLACES[app]),
      }),
      app,
      vital,
    };
  }),
);
