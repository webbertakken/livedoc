'use client';

// How a sheet tab's menu reaches the open sheet's side panels (docs/specs/029-sheets/spreadsheet.md "Sheets in the
// sheet bar"): the sheet bar sits beside the open sheet's parts, which hold the panels and listen for what they may
// run (Protect Sheet for an Editor, View Comments for someone who comments, D809); the bar dims what nobody hears.
import { createContext, useSyncExternalStore } from 'react';
import { createListeners } from '@/lib/listeners';

export type SheetTabRequest = 'protect' | 'view-comments';

type Listener = (tabId: string) => void;

export type SheetTabChannel = {
  // Asks for the request on the sheet on this tab.
  open: (request: SheetTabRequest, tabId: string) => void;
  // The open sheet's parts listen while mounted and allowed.
  listen: (request: SheetTabRequest, fn: Listener | null) => void;
  heard: (request: SheetTabRequest) => boolean;
  subscribe: (fn: () => void) => () => void;
};

export function createSheetTabChannel(): SheetTabChannel {
  const listening = new Map<SheetTabRequest, Listener>();
  const changes = createListeners();
  return {
    open: (request, tabId) => listening.get(request)?.(tabId),
    listen: (request, fn) => {
      if (fn) listening.set(request, fn);
      else listening.delete(request);
      changes.notify();
    },
    heard: (request) => listening.has(request),
    subscribe: changes.subscribe,
  };
}

const NOTHING = () => () => {};

/** Whether the open sheet's parts hear the request now, for a menu to dim it while they do not. */
export function useSheetTabHeard(
  channel: SheetTabChannel | null,
  request: SheetTabRequest,
): boolean {
  return useSyncExternalStore(
    channel?.subscribe ?? NOTHING,
    () => channel?.heard(request) ?? false,
    () => false,
  );
}

export const SheetTabContext = createContext<SheetTabChannel | null>(null);
