'use client';

// The office shell's panels for one kind (docs/specs/004-interface-design/office-shell.md "Side panels"): which are open,
// remembered per kind, the right panel's width, remembered for every kind, and the menu items that open them.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import type { OfficeActions } from './office-catalogue';
import {
  readOfficePanelWidth,
  readOpenPanels,
  writeOfficePanelWidth,
  writeOpenPanels,
} from './office-panel-store';
import { OpenPanels, type OfficePanelSide, type OfficePanelSpec } from './office-panels';

export type OfficePanelsState = {
  open: OpenPanels;
  // Binds each panel's menu item: chosen, it opens or closes the panel; checked while it is open.
  actions: OfficeActions;
  close: (side: OfficePanelSide) => void;
  // Puts focus in a panel, opening it first where it is closed (a shortcut that goes to a panel).
  reveal: (panel: OfficePanelSpec) => void;
  // Bumped each time a person opens a panel, so it takes focus.
  focusNonce: number;
  width: number;
  setWidth: (width: number) => void;
  saveWidth: () => void;
};

/** A panel's name to telemetry: its title's words joined, each capitalised (`Line numbers` is `LineNumbers`). */
const telemetryName = (title: string): string =>
  title
    .split(/\s+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join('');

export function useOfficePanels({
  kind,
  panels,
  onFocusDocument,
  writes = true,
  reviews = true,
  first,
}: {
  // `TextDocument`: `UI · Opened · TextDocumentPanel<Title>`, and where its open panels are kept.
  kind: 'TextDocument' | 'PdfDocument' | 'Spreadsheet';
  panels: readonly OfficePanelSpec[];
  // Gives the keyboard back to the document once a panel closes.
  onFocusDocument: () => void;
  // The session writes: an Editor's panels are offered (office-shell.md "Side panels").
  writes?: boolean;
  // Comments and suggestions are shown (not Viewing, not a Viewer): a review panel is offered.
  reviews?: boolean;
  // The panels open while nothing is remembered for the kind (a text document's outline on a wide window).
  first?: () => OpenPanels;
}): OfficePanelsState {
  const [stored, setOpen] = useState<OpenPanels>(() => readOpenPanels(kind, panels, first?.()));
  const [focusNonce, setFocusNonce] = useState(0);
  const [width, setWidth] = useState(readOfficePanelWidth);
  // A panel the session is not offered is shown closed, still remembered open for when it is.
  const offers = useCallback(
    (panel: OfficePanelSpec | undefined) =>
      (writes || !panel?.editorsOnly) && (reviews || !panel?.review),
    [writes, reviews],
  );
  const offered = useCallback(
    (id: string | null) => (id !== null && offers(panels.find((p) => p.id === id)) ? id : null),
    [panels, offers],
  );
  const open = useMemo(
    (): OpenPanels => ({ left: offered(stored.left), right: offered(stored.right) }),
    [offered, stored],
  );

  // A panel no longer offered (a mode changed) goes with whatever focus it held: the document takes the keyboard back,
  // so the person's keys still reach the surface.
  const shownBefore = useRef(open);
  useEffect(() => {
    const was = shownBefore.current;
    shownBefore.current = open;
    const hid = (['left', 'right'] as const).some(
      (side) => was[side] !== null && open[side] === null && stored[side] === was[side],
    );
    if (!hid) return;
    const lost = document.activeElement === null || document.activeElement === document.body;
    debugLog('[office] panel hidden', { lost });
    if (lost) onFocusDocument();
  }, [open, stored, onFocusDocument]);

  const change = useCallback(
    (next: OpenPanels) => {
      setOpen(next);
      writeOpenPanels(kind, next);
    },
    [kind],
  );

  const close = useCallback(
    (side: OfficePanelSide) => {
      debugLog('[office] panel closed', { side });
      change(OpenPanels.close(stored, side));
      onFocusDocument();
    },
    [change, stored, onFocusDocument],
  );

  const openPanel = useCallback(
    (panel: OfficePanelSpec) => {
      track('UI', 'Opened', `${kind}Panel${telemetryName(panel.title)}`);
      debugLog('[office] panel open', { id: panel.id });
      change(OpenPanels.toggle(stored, panel));
      setFocusNonce((n) => n + 1);
    },
    [kind, change, stored],
  );

  const actions = useMemo(() => {
    const out: Record<string, OfficeActions[string]> = {};
    for (const panel of panels) {
      if (!offers(panel)) continue;
      const isOpen = open[panel.side] === panel.id;
      const toggle = {
        checked: isOpen,
        run: () => (isOpen ? close(panel.side) : openPanel(panel)),
      };
      for (const item of [panel.item, ...(panel.alsoItems ?? [])]) out[item] = toggle;
    }
    return out;
  }, [panels, open, close, openPanel, offers]);

  const reveal = useCallback(
    (panel: OfficePanelSpec) => {
      if (open[panel.side] === panel.id) setFocusNonce((n) => n + 1);
      else openPanel(panel);
    },
    [open, openPanel],
  );

  return {
    open,
    actions,
    close,
    reveal,
    focusNonce,
    width,
    setWidth,
    saveWidth: () => writeOfficePanelWidth(width),
  };
}
