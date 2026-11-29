'use client';

// A part of the editor loaded on first use (docs/specs/034-text-documents/performance.md "Loaded on first use"): a
// dialog or a panel that is shown only when asked for, kept out of the code the surface loads to open. It fetches its
// code once, on its first render or when prefetched (while the browser is idle once the surface is ready, or at once
// when a pointer or focus reaches the menu bar or the toolbar), and draws nothing until it has it. One that cannot load
// is closed again through its `onClose`, said in a toast and logged; its next render fetches it anew.
import { useEffect, useRef, useSyncExternalStore, type ComponentType } from 'react';
import { useToast } from '@/hooks/ui/useToast';
import { registerPart } from './lazy-part-registry';

/** What a part that could not load says. */
export const LAZY_PART_FAILED = 'That could not open. Check your connection, then try again.';

/** A part, and its prefetch: true once its code is here, false when it could not be fetched. */
export type LazyPart<P> = ComponentType<P> & { readonly prefetch: () => Promise<boolean> };

export function lazyPart<P extends object>(
  name: string,
  load: () => Promise<ComponentType<P>>,
): LazyPart<P> {
  let component: ComponentType<P> | null = null;
  let pending: Promise<boolean> | null = null;
  const listeners = new Set<() => void>();
  const fetch = (): Promise<boolean> => {
    if (component) return Promise.resolve(true);
    pending ??= load().then(
      (loaded) => {
        component = loaded;
        for (const listener of listeners) listener();
        return true;
      },
      (err: unknown) => {
        // Forgotten, so the next try fetches it anew.
        pending = null;
        console.warn(`[lazy-part] failed ${name}`, err);
        return false;
      },
    );
    return pending;
  };
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  registerPart({ fetch, loaded: () => component !== null });

  function Part(props: P) {
    const Loaded = useSyncExternalStore(
      subscribe,
      () => component,
      () => component,
    );
    const toast = useToast();
    // Read when a load fails, so the fetch runs once per mount whatever the props become meanwhile.
    const failed = useRef(() => {});
    failed.current = () => {
      toast.warning(LAZY_PART_FAILED);
      (props as { onClose?: () => void }).onClose?.();
    };
    useEffect(() => {
      if (component) return;
      let shown = true;
      void fetch().then((ok) => {
        if (!ok && shown) failed.current();
      });
      return () => {
        shown = false;
      };
    }, []);
    return Loaded ? <Loaded {...props} /> : null;
  }
  Part.displayName = `LazyPart(${name})`;
  return Object.assign(Part, { prefetch: fetch });
}
