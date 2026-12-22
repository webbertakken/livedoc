'use client';

// Dark pages (docs/specs/035-pdf-documents/dark-pages.md "What it is, and is not", "The setting", "Accessibility"):
// one person's setting, kept with their preferences so it follows the account, and View's item that flips it. The
// look the pages then have is usePdfPagesLook's.
import { useCallback, useMemo, useState } from 'react';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import { readUserPreferences, writeUserPreferences } from '@/lib/user-preferences';
import { DARK_PAGES } from './pdf-menus';
import { storedDarkPages, usePdfPagesLook } from './usePdfPagesLook';

/** "Errors": said when a person's choice could not be kept (dark-pages.md; fields.md, Highlight fields). */
export const PDF_CHOICE_NOT_SAVED_COPY =
  'Your choice couldn’t be saved. It applies until you close this PDF.';

/** Keeps the setting on the freshest preferences, synced for `ownerId`; false where it could not be kept. */
export function keepDarkPages(on: boolean, ownerId: string | null): boolean {
  writeUserPreferences({ ...readUserPreferences(), pdfDarkPages: on }, ownerId);
  return storedDarkPages() === on;
}

export function usePdfDarkPages({
  ownerId,
  onProblem,
}: {
  // The person: their preferences sync to their account, or to this browser.
  ownerId: string | null;
  // What the title row says when the choice could not be kept.
  onProblem: (problem: string) => void;
}) {
  // A choice that could not be kept still applies while this PDF is open.
  const [unkept, setUnkept] = useState<boolean | null>(null);
  const { look, offered, setting, on } = usePdfPagesLook(unkept);

  /** Sets it, as a person’s choice. Counted by the caller, before it is kept. */
  const choose = useCallback(
    (on: boolean) => {
      debugLog(`[pdf] dark-pages on=${on ? 'yes' : 'no'}`);
      if (keepDarkPages(on, ownerId)) return setUnkept(null);
      debugLog('[pdf] dark-pages not-saved');
      setUnkept(on);
      onProblem(PDF_CHOICE_NOT_SAVED_COPY);
    },
    [ownerId, onProblem],
  );

  const actions: OfficeActions = useMemo(
    () =>
      offered
        ? {
            [DARK_PAGES]: {
              run: () => {
                // Counted before it is kept, as every setting’s flip is.
                track('Pdf', 'Toggled', on ? 'DarkPagesOff' : 'DarkPagesOn');
                choose(!on);
              },
              checked: on,
            },
          }
        : {},
    [offered, on, choose],
  );

  return { look, offered, setting, choose, actions };
}
