'use client';

// The Plan part's handle in the first load (docs/specs/006-document/kinds-outside-the-canvas.md "The Plan part"):
// Plan's state loads on demand, once a document has a Plan tab or Plan items, and mounts beside the core. This module
// starts that load, keeps the host once it is in and the state the host publishes, and lets an act wait for it. It
// names nothing of Plan's code: the host is imported on demand and its state is only a type here.
import { type ComponentType, useSyncExternalStore } from 'react';
import { debugLog } from '@/lib/debug-log';
import type { PlanState } from '@/components/plan/part/usePlanPart';

export type { PlanState };

type Snapshot = {
  /** The document the part is wanted for: the slot mounts the host only for it, so another document starts afresh. */
  wantedFor: string | null;
  /** The host component, once its code is in. */
  Host: ComponentType | null;
  /** What the mounted host publishes, null until it mounts and after it unmounts. */
  state: PlanState | null;
};

let snapshot: Snapshot = { wantedFor: null, Host: null, state: null };
let hostLoad: Promise<void> | null = null;
const listeners = new Set<() => void>();
type Waiter = {
  documentId: string;
  settle: (state: PlanState) => void;
  fail: (error: unknown) => void;
};
const waiting = new Set<Waiter>();

function update(next: Partial<Snapshot>): void {
  snapshot = { ...snapshot, ...next };
  for (const listener of listeners) listener();
}

function loadHost(why: string): Promise<void> {
  hostLoad ??= import('@/components/plan/part/PlanPartHost').then(
    (module) => {
      update({ Host: module.PlanPartHost });
      debugLog(`[plan-part] loaded ms=${Math.round(performance.now())} why=${why}`);
    },
    (error: unknown) => {
      // A failed chunk load is tried again by the next request rather than remembered.
      hostLoad = null;
      console.error('[plan-part] load failed', { why, error });
      throw error;
    },
  );
  return hostLoad;
}

/** Wants the part for a document: loads its code once, and the slot mounts it for that document. */
export function requestPlanPart(documentId: string, why: string): Promise<void> {
  if (snapshot.wantedFor !== documentId) {
    debugLog('[plan-part] requested', { documentId, why });
    update({ wantedFor: documentId, state: null });
  }
  return loadHost(why);
}

/**
 * The part's state once it is in for this document, requesting it first: an act that needs Plan awaits this. It fails
 * when the part's code fails to load, so the act can say so and be tried again.
 */
export function whenPlanPart(documentId: string, act: string): Promise<PlanState> {
  const now = planStateFor(documentId);
  if (now) return Promise.resolve(now);
  const started = performance.now();
  const arrived = new Promise<PlanState>((resolve, reject) => {
    const waiter: Waiter = {
      documentId,
      settle: (state) => {
        waiting.delete(waiter);
        debugLog(`[plan-part] waited act=${act} ms=${Math.round(performance.now() - started)}`);
        resolve(state);
      },
      fail: (error) => {
        waiting.delete(waiter);
        reject(error);
      },
    };
    waiting.add(waiter);
  });
  requestPlanPart(documentId, act).catch((error: unknown) => {
    for (const waiter of [...waiting]) if (waiter.documentId === documentId) waiter.fail(error);
  });
  return arrived;
}

/**
 * Runs an act of Plan's for this document: at once when the part is in, else once it is, so a press made before the
 * part loads is kept rather than lost. A part that fails to load runs nothing (the store has logged it).
 */
export function withPlanPart(
  documentId: string | null,
  act: string,
  run: (state: PlanState) => void,
): void {
  if (!documentId) {
    debugLog('[plan-part] act without a document', { act });
    return;
  }
  const now = planStateFor(documentId);
  if (now) return run(now);
  whenPlanPart(documentId, act).then(run, () => debugLog('[plan-part] act dropped', { act }));
}

/** The host publishes its state (null as it unmounts); whoever waits for its document is answered once it is there. */
export function publishPlanState(state: PlanState | null): void {
  update({ state });
  if (!state) return;
  for (const waiter of [...waiting])
    if (waiter.documentId === snapshot.wantedFor) waiter.settle(state);
}

/** The published state when the part is in for this document, else null: read at call time, never while rendering. */
export function planStateFor(documentId: string): PlanState | null {
  return snapshot.wantedFor === documentId ? snapshot.state : null;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const now = (): Snapshot => snapshot;
const none: Snapshot = { wantedFor: null, Host: null, state: null };

/** Plan's state, null until the part is in: a reader outside the part draws nothing of Plan meanwhile. */
export function usePlanState(): PlanState | null {
  return useSyncExternalStore(subscribe, now, () => none).state;
}

/**
 * One field of Plan's state, null until the part is in: its reader re-renders only when that field changes. The core
 * reads only this way, since the host re-renders with the core and publishes fresh fields of its own each time.
 */
export function usePlanStateField<K extends keyof PlanState>(key: K): PlanState[K] | null {
  return useSyncExternalStore(
    subscribe,
    () => snapshot.state?.[key] ?? null,
    () => null,
  );
}

/** The host to mount for this document, once it is wanted for it and its code is in. */
export function usePlanPartHost(documentId: string | null): ComponentType | null {
  const { wantedFor, Host } = useSyncExternalStore(subscribe, now, () => none);
  return documentId !== null && wantedFor === documentId ? Host : null;
}
