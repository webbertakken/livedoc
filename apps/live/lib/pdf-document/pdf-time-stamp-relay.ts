'use client';

// The time stamp authority as the page reaches it (docs/specs/035-pdf-documents/signing.md "The time stamp
// authority", "The relay", "The revocation relay"): its name from the host's capabilities, absent where none is
// configured; and the relays the engine sends its time stamp query and its revocation asks to, with the headers that
// say who asks, as every api request carries them.
import { useEffect, useState } from 'react';
import type { RevocationRelay, TimeStampRelay } from '@livedoc/pdf-documents/signing';
import { apiGetCapabilities } from '@/lib/api/capabilities';
import { API_BASE, apiFetch } from '@/lib/api/core';

/** Where the engine sends a time stamp query: the api's relay, asked as the api client asks. */
export const pdfTimeStampRelay = (): TimeStampRelay => ({
  url: `${API_BASE}/pdf/time-stamp`,
  fetch: (input, init) => apiFetch(input instanceof Request ? input.url : input.toString(), init),
});

/** Where the engine asks for revocation data: the api's revocation relay, asked as the api client asks. */
export const pdfRevocationRelay = (): RevocationRelay => ({
  url: `${API_BASE}/pdf/revocation`,
  fetch: (input, init) => apiFetch(input instanceof Request ? input.url : input.toString(), init),
});

/** The name of the time stamp authority the host configured; null where none is, or until the host has said. */
export function usePdfTimeStampAuthority(): string | null {
  const [authority, setAuthority] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void apiGetCapabilities().then((caps) => {
      if (live) setAuthority(caps.pdfTimeStampAuthority?.trim() || null);
    });
    return () => {
      live = false;
    };
  }, []);
  return authority;
}
