import { useEffect, useState } from 'react';
import { apiGetCapabilities } from '@/lib/api/capabilities';

/**
 * Whether the host stores files (docs/specs/006-document/blob-store.md "Without object storage"): null until it says,
 * and while it cannot be asked (a failed request, an older api), so nothing is refused on a guess.
 */
export function useFilesEnabled(): boolean | null {
  const [filesEnabled, setFilesEnabled] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    void apiGetCapabilities().then((caps) => {
      if (live) setFilesEnabled(caps.filesEnabled ?? null);
    });
    return () => {
      live = false;
    };
  }, []);
  return filesEnabled;
}
