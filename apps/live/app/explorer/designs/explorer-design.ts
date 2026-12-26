'use client';

// Which design draws the Explorer (docs/specs/013-workspace/explorer-designs.md "Choosing one"): Split until the
// person picks another, kept in this browser. `?design=<name>` picks one and leaves the address.
import { useEffect, useSyncExternalStore } from 'react';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { useExplorerSurface } from '../explorer-surface';

/** As the menus list them: the default, the one before it, then the others. */
export const EXPLORER_DESIGNS = ['split', 'classic', 'daybook', 'index', 'lightbox'] as const;
export type ExplorerDesign = (typeof EXPLORER_DESIGNS)[number];
/** The designs that draw the whole surface themselves. */
export type DrawnDesign = Exclude<ExplorerDesign, 'classic'>;

/** What draws the Explorer until a person picks another. */
export const DEFAULT_DESIGN = 'split' as const satisfies ExplorerDesign;

export const DESIGN_LABELS: Readonly<Record<ExplorerDesign, string>> = {
  split: 'Split',
  classic: 'Classic',
  daybook: 'Daybook',
  index: 'Index',
  lightbox: 'Lightbox',
};

export const DESIGN_STORAGE_KEY = 'livedoc:v2:explorer-design';
const DESIGN_PARAM = 'design';

export function isExplorerDesign(value: unknown): value is ExplorerDesign {
  return EXPLORER_DESIGNS.some((design) => design === value);
}

function readStored(): ExplorerDesign {
  try {
    const stored = window.localStorage.getItem(DESIGN_STORAGE_KEY);
    return isExplorerDesign(stored) ? stored : DEFAULT_DESIGN;
  } catch (error) {
    // Storage refused (a private window): the design lasts as long as the page.
    console.warn('[explorer-design] not readable', error);
    return DEFAULT_DESIGN;
  }
}

let current: ExplorerDesign | null = null;
const listeners = new Set<() => void>();

function write(design: ExplorerDesign): void {
  current = design;
  try {
    window.localStorage.setItem(DESIGN_STORAGE_KEY, design);
  } catch (error) {
    console.warn('[explorer-design] not kept', error);
  }
  debugLog(`[explorer-design] design=${design}`);
}

/** The design an address names, or null. */
function namedInAddress(): ExplorerDesign | null {
  const named = new URL(window.location.href).searchParams.get(DESIGN_PARAM);
  if (named === null) return null;
  if (isExplorerDesign(named)) return named;
  console.warn('[explorer-design] unknown design in the address');
  return null;
}

/** The design in use: read once per page, one the address names first. */
export function currentExplorerDesign(): ExplorerDesign {
  current ??= namedInAddress() ?? readStored();
  return current;
}

/** Keeps the design the address named, and takes it out of the address. */
function settleAddress(): void {
  const url = new URL(window.location.href);
  if (!url.searchParams.has(DESIGN_PARAM)) return;
  write(currentExplorerDesign());
  url.searchParams.delete(DESIGN_PARAM);
  window.history.replaceState(window.history.state, '', url);
}

export function pickExplorerDesign(design: ExplorerDesign): void {
  if (design === currentExplorerDesign()) return;
  track('Explorer', 'Selected', `Design.${DESIGN_LABELS[design]}`);
  write(design);
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The design that draws this page; a workspace frame always draws Classic. */
export function useExplorerDesign(): ExplorerDesign {
  const design = useSyncExternalStore(subscribe, currentExplorerDesign, () => DEFAULT_DESIGN);
  useEffect(settleAddress, []);
  return useExplorerSurface() === 'workbench' ? 'classic' : design;
}

/** Test seam: read the design afresh. */
export function forgetExplorerDesign(): void {
  current = null;
}
