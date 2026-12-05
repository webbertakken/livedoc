// Revocation data as the engine asks for it (docs/specs/035-pdf-documents/signing.md "Verification information when
// signing", "The revocation relay"): LibPDF's provider, each OCSP reply or CRL asked of the api's relay for a
// certificate that names an address of that kind, nothing asked for one that names none; and the fetch LibPDF would
// build an issuer chain with, which refuses every call, so the chain is only what the certificate file and the time
// stamp carry. What it got is counted, so a signing says whether verification information was added.
import type { RevocationProvider } from '@libpdf/core';
import { revocationAddresses, type RevocationKind } from './revocation-addresses';
import type { TimeStampRelay } from './time-stamp-authority';

/** Where revocation data is asked for: the relay's address and the headers that say who asks; a `fetch` in tests. */
export type RevocationRelay = TimeStampRelay;

/** What a gathering got: OCSP replies, CRLs, and the certificates that name an address but got nothing. */
export type VerificationGathered = {
  readonly ocsp: number;
  readonly crls: number;
  readonly missing: number;
};

/** Whether a gathering added anything to verify with. */
export const gatheredAny = (gathered: VerificationGathered): boolean =>
  gathered.ocsp + gathered.crls > 0;

const base64 = (bytes: Uint8Array): string => {
  let text = '';
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text);
};

const keyOf = (bytes: Uint8Array) => base64(bytes);

/** The relay as LibPDF's revocation provider, the refusing fetch, and what it got. */
export function relayRevocation(relay: RevocationRelay): {
  provider: RevocationProvider;
  refusingFetch: typeof globalThis.fetch;
  gathered: () => VerificationGathered;
} {
  const send = relay.fetch ?? globalThis.fetch.bind(globalThis);
  const asked = new Set<string>();
  const answered = new Set<string>();
  let ocsp = 0;
  let crls = 0;

  const ask = async (
    kind: RevocationKind,
    certificate: Uint8Array,
    issuer: Uint8Array | null,
  ): Promise<Uint8Array | null> => {
    const addresses = revocationAddresses(certificate);
    if (!addresses || addresses[kind].length === 0) return null;
    const key = keyOf(certificate);
    asked.add(key);
    try {
      const reply = await send(relay.url, {
        method: 'POST',
        headers: { ...relay.headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind,
          certificate: base64(certificate),
          ...(issuer ? { issuer: base64(issuer) } : {}),
        }),
      });
      if (!reply.ok) return null;
      const bytes = new Uint8Array(await reply.arrayBuffer());
      if (bytes.length === 0) return null;
      answered.add(key);
      if (kind === 'ocsp') ocsp += 1;
      else crls += 1;
      return bytes;
    } catch {
      return null;
    }
  };

  return {
    provider: {
      getOCSP: (certificate, issuer) => ask('ocsp', certificate, issuer),
      getCRL: (certificate) => ask('crl', certificate, null),
    },
    refusingFetch: () => Promise.reject(new TypeError('issuer certificates are not fetched')),
    gathered: () => ({
      ocsp,
      crls,
      missing: [...asked].filter((key) => !answered.has(key)).length,
    }),
  };
}
