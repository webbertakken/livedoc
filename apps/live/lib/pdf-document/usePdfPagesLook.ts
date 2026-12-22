'use client';

// The look a person's pages have (docs/specs/035-pdf-documents/dark-pages.md "What it is, and is not", "The setting"):
// Dark pages, offered in the dark scheme only and never where the system forces its colours, read live from the
// person's preferences wherever they are flipped. Missing is on: the pages follow the dark scheme until the person
// turns it off.
import { useSyncExternalStore } from 'react';
import type { PageLook } from '@livedoc/pdf-documents';
import { useAppearance, useMediaQuery } from '@livedoc/ui';
import { PREFERENCES_CHANGED_EVENT, readUserPreferences } from '@/lib/user-preferences';

const FORCED_COLOURS = '(forced-colors: active)';

function subscribe(changed: () => void): () => void {
  window.addEventListener(PREFERENCES_CHANGED_EVENT, changed);
  window.addEventListener('storage', changed);
  return () => {
    window.removeEventListener(PREFERENCES_CHANGED_EVENT, changed);
    window.removeEventListener('storage', changed);
  };
}
export const storedDarkPages = (): boolean | undefined => readUserPreferences().pdfDarkPages;
const notOnTheServer = (): undefined => undefined;

/** `unkept`: a choice made here that could not be kept, over the kept one; none: what is kept. */
export function usePdfPagesLook(unkept: boolean | null = null): {
  look: PageLook;
  offered: boolean;
  setting: boolean | undefined;
  on: boolean;
} {
  const kept = useSyncExternalStore(subscribe, storedDarkPages, notOnTheServer);
  const setting = unkept ?? kept;
  const on = setting !== false;
  const { appearance } = useAppearance();
  const forced = useMediaQuery(FORCED_COLOURS);
  const offered = appearance === 'dark' && !forced;
  return { look: offered && on ? 'dark' : 'paper', offered, setting, on };
}
