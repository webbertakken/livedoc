// The time stamp authority as the engine asks it (docs/specs/035-pdf-documents/signing.md "The relay"): an RFC 3161
// query over HTTP to the api's relay, held to the api's own wait, and whether it went unanswered, which a signing or
// a time stamp alone then says by name rather than as a failure.
import { HttpTimestampAuthority, type TimestampAuthority } from '@libpdf/core';
import { PDF_TIME_STAMP_TIMEOUT_MS } from '../limits';

/** Where a time stamp query is sent: the relay's address and the headers that say who asks. */
export type TimeStampRelay = {
  readonly url: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly fetch?: typeof globalThis.fetch;
};

/** The relay as LibPDF's authority, and whether it has gone unanswered. */
export function relayAuthority(relay: TimeStampRelay): {
  authority: TimestampAuthority;
  unanswered: () => boolean;
} {
  const http = new HttpTimestampAuthority(relay.url, {
    timeout: PDF_TIME_STAMP_TIMEOUT_MS,
    ...(relay.headers ? { headers: { ...relay.headers } } : {}),
    ...(relay.fetch ? { fetch: relay.fetch } : {}),
  });
  let failed = false;
  return {
    authority: {
      timestamp: (digest, algorithm) =>
        http.timestamp(digest, algorithm).catch((error: unknown) => {
          failed = true;
          throw error;
        }),
    },
    unanswered: () => failed,
  };
}
