'use client';

import { useEffect } from 'react';
import { startReflex } from '@livedoc/telemetry-client/reflex';

/** Tells Reflex of visits and uncaught errors (docs/specs/017-telemetry/reflex.md). Mounted once in each root layout. */
export function ReflexBoot() {
  useEffect(() => startReflex(), []);
  return null;
}
