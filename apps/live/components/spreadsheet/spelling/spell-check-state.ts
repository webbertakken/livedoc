'use client';

// Spell Check's state (docs/specs/029-sheets/settings.md "Spelling"): whether the card is open, the misspelling it
// shows and those it showed before (for Previous), and the words set aside with Ignore until the page is closed; held
// by the spreadsheet's surface so the card stays as the walk goes from sheet to sheet (each sheet's parts mount
// afresh), with the shown sheets it walks through, in the sheet bar's order.
import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import type { SpellMisspelling } from '@/lib/spreadsheet/spell-check-walk';

export type SpellCheckState = {
  open: boolean;
  // The misspelling shown; null with none left (or before the first is found).
  current: SpellMisspelling | null;
  // Whether the walk is looking for the next one.
  looking: boolean;
  ignored: ReadonlySet<string>;
  shownTabIds: readonly string[];
  start: () => void;
  close: () => void;
  look: () => void;
  // Shows a misspelling (or none left), the one shown before kept for Previous.
  show: (next: SpellMisspelling | null) => void;
  // The misspelling shown before the current one, taken off the trail, or null.
  back: () => SpellMisspelling | null;
  ignore: (word: string) => void;
};

export function useSpellCheckState(shownTabIds: readonly string[]): SpellCheckState {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState<SpellMisspelling | null>(null);
  const [trail, setTrail] = useState<readonly SpellMisspelling[]>([]);
  const [looking, setLooking] = useState(false);
  const [ignored, setIgnored] = useState<ReadonlySet<string>>(new Set());
  const start = useCallback(() => {
    setOpen(true);
    setCurrent(null);
    setTrail([]);
    setLooking(true);
  }, []);
  const close = useCallback(() => {
    setOpen(false);
    setCurrent(null);
    setTrail([]);
    setLooking(false);
  }, []);
  const look = useCallback(() => setLooking(true), []);
  const show = useCallback(
    (next: SpellMisspelling | null) => {
      if (current) setTrail((t) => [...t, current]);
      setCurrent(next);
      setLooking(false);
    },
    [current],
  );
  const back = useCallback((): SpellMisspelling | null => {
    const last = trail.at(-1) ?? null;
    if (!last) return null;
    setTrail(trail.slice(0, -1));
    setCurrent(last);
    return last;
  }, [trail]);
  const ignore = useCallback((word: string) => setIgnored((was) => new Set(was).add(word)), []);
  return useMemo(
    () => ({
      open,
      current,
      looking,
      ignored,
      shownTabIds,
      start,
      close,
      look,
      show,
      back,
      ignore,
    }),
    [open, current, looking, ignored, shownTabIds, start, close, look, show, back, ignore],
  );
}

export const SpellCheckContext = createContext<SpellCheckState | null>(null);

/** The surface's Spell Check state; null outside a spreadsheet's surface. */
export const useSpellCheck = (): SpellCheckState | null => useContext(SpellCheckContext);
