'use client';

import { createContext, useContext } from 'react';

// Every metric's plain-language sentence (docs/specs/017-telemetry/telemetry.md, "Every metric says what someone did")
// comes from a catalogue of sentences too large for the page's first load. The page loads it beside the summary and
// hands the lookup down; a card drawn without it (a test, a failed load) shows no sentence rather than a wrong one.

export type Explain = (category: string, action: string, type: string | null) => string;

export const ExplainContext = createContext<Explain | null>(null);

/** The sentence lookup, once loaded; null before. */
export const useExplain = (): Explain | null => useContext(ExplainContext);

/** Loads the sentence catalogue: its own chunk, off the page's first load. */
export const loadExplain = (): Promise<Explain> =>
  import('./event-explanation').then((m) => m.eventExplanation);
