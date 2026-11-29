'use client';

// Whether this deployment stores images: the gallery's list, asked once per owner, answers 503 where it does not
// (lib/image-storage.ts). A probe that fails leaves it ready, so a refused upload says why instead. A workbench's frame
// never asks: it may not list the gallery (docs/specs/013-workspace/workbench-embeds.md), its picker uploads alone, and
// an upload refused says why.
import { useEffect, useState } from 'react';
import { apiListImages } from '@/lib/api-client';
import { getWorkbenchConfinement } from '@/lib/api/workbench-confinement';
import { debugLog } from '@/lib/debug-log';
import type { ImageStorage } from '@/lib/image-storage';

export function useImageStorage(ownerId: string, probe: boolean): ImageStorage {
  const [storage, setStorage] = useState<ImageStorage>('ready');
  useEffect(() => {
    if (!probe || getWorkbenchConfinement() !== null) return;
    let live = true;
    apiListImages(ownerId)
      .then((list) => {
        if (!live) return;
        const read: ImageStorage = list === null ? 'unavailable' : 'ready';
        setStorage(read);
        debugLog(`[image-storage] probe ${read}`);
      })
      .catch(() => debugLog('[image-storage] probe failed'));
    return () => {
      live = false;
    };
  }, [ownerId, probe]);
  return storage;
}
