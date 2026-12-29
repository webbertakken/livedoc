// How long our key moments take, as Reflex reads it (docs/specs/017-telemetry/reflex.md "The timings"): each timing of the
// dashboard with its buckets as ranges, and Google's thresholds where it has any.

import {
  TIMING_METRICS,
  TIMING_SCALES,
  timingBuckets,
  WEB_VITAL_THRESHOLDS,
} from '@livedoc/api-schema';
import type { TimingChart } from './catalogue/timings';
import { EDITOR_TIMING_CHARTS, WEB_VITAL_CHARTS } from './metric-catalogue';
import type { Told } from './reflex-names';

export type Timing = {
  readonly name: string;
  readonly means: string;
  readonly unit?: 'ms';
  readonly ranges: readonly { readonly events: readonly Told[]; readonly upTo?: number }[];
  readonly good?: number;
  readonly poor?: number;
};

function timingOf({ timing, moment, vital, category, action }: TimingChart): Timing {
  const scale = TIMING_METRICS.get(timing);
  if (!scale) throw new Error(`${timing} is on no scale`);
  const { unit } = TIMING_SCALES[scale];
  return {
    name: moment.did,
    means: moment.measured,
    ...(unit === '' ? {} : { unit }),
    ranges: timingBuckets(scale).map(({ token, upper }) => ({
      events: [[category, action, `${timing}.${token}`]],
      ...(upper === null ? {} : { upTo: upper }),
    })),
    ...(vital === undefined ? {} : WEB_VITAL_THRESHOLDS[vital]),
  };
}

export const reflexTimings = (): readonly Timing[] =>
  [...EDITOR_TIMING_CHARTS, ...WEB_VITAL_CHARTS].map(timingOf);
