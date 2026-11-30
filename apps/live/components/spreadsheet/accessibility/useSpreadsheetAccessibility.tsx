'use client';

// Tools › Accessibility (docs/specs/029-sheets/settings.md "Accessibility settings", D574-D576): the shared dialog with
// Announce formula on cell focus under screen reader support; Ctrl+Alt+Z (⌘+Option+Z) turning support over, said
// through this title row's own polite live region; while it is on, the Accessibility menu after Help.
import { useCallback, useMemo, useState } from 'react';
import { debugLog } from '@/lib/debug-log';
import { lazyPart } from '@/lib/lazy-part';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import {
  readScreenReaderSupport,
  SCREEN_READER_DISABLED,
  SCREEN_READER_ENABLED,
  useScreenReaderSupport,
  writeScreenReaderSupport,
} from '@/lib/office/screen-reader-support';
import { useAnnounceFormula, writeAnnounceFormula } from '@/lib/spreadsheet/sheet-announce-formula';
import { track } from '@/lib/telemetry';

// Drawn only when asked for: loaded on first use (performance.md "Loaded on first use").
const OfficeAccessibilityDialog = lazyPart('OfficeAccessibilityDialog', () =>
  import('@/components/office/OfficeAccessibilityDialog').then((m) => m.OfficeAccessibilityDialog),
);

/** Tools › Accessibility, the Accessibility menu's Accessibility Settings, and the key's registry row. */
export const ACCESSIBILITY_ITEM = 'accessibility';
export const ACCESSIBILITY_SETTINGS_ITEM = 'accessibility-settings';
export const SCREEN_READER_KEY = 'screen-reader-support';
export const ANNOUNCE_FORMULA_LABEL = 'Announce formula on cell focus';

export function useSpreadsheetAccessibility({
  ownerId,
  onClosed,
}: {
  /** The person: the settings follow their account, else this browser. */
  ownerId: string | null;
  onClosed: () => void;
}) {
  const on = useScreenReaderSupport();
  const announceFormula = useAnnounceFormula();
  const [open, setOpen] = useState(false);
  const [said, setSaid] = useState({ text: '', n: 0 });

  const toggle = useCallback(
    (next: boolean) => {
      // Counted before it is kept, as every setting flip is.
      track('Spreadsheet', 'Toggled', next ? 'ScreenReaderSupportOn' : 'ScreenReaderSupportOff');
      writeScreenReaderSupport(next, ownerId);
      debugLog('[spreadsheet] screen reader', { on: next });
      setSaid((was) => ({
        text: next ? SCREEN_READER_ENABLED : SCREEN_READER_DISABLED,
        n: was.n + 1,
      }));
    },
    [ownerId],
  );

  const actions = useMemo((): OfficeActions => {
    const openDialog = { run: () => setOpen(true) };
    return {
      [ACCESSIBILITY_ITEM]: openDialog,
      [SCREEN_READER_KEY]: { run: () => toggle(!readScreenReaderSupport()) },
      ...(on ? { [ACCESSIBILITY_SETTINGS_ITEM]: openDialog } : {}),
    };
  }, [on, toggle]);

  const close = () => {
    setOpen(false);
    onClosed();
  };
  const dialog = open ? (
    <OfficeAccessibilityDialog
      screenReader={on}
      onScreenReader={toggle}
      extra={{
        label: ANNOUNCE_FORMULA_LABEL,
        checked: announceFormula,
        onChange: (next) => {
          track('Spreadsheet', 'Toggled', next ? 'AnnounceFormulaOn' : 'AnnounceFormulaOff');
          writeAnnounceFormula(next, ownerId);
          debugLog('[spreadsheet] announce formula', { on: next });
        },
      }}
      onClose={close}
    />
  ) : null;

  // The alternating no-break space makes a repeated sentence a change, so it is read again.
  const region = (
    <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
      {said.text}
      {said.n % 2 === 1 ? '\u00a0' : ''}
    </p>
  );

  return { on, actions, dialog, region };
}
