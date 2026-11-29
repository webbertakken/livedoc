// A report's body (docs/specs/016-platform/bug-reports.md "Filing" step 1, docs/specs/016-platform/abuse-reports.md
// "Filing" step 1): its text held to a size, refused before reading where the declared length is over, and its JSON.
import { json } from '../responses';

export const payloadTooLarge = () => json({ error: 'payload_too_large' }, { status: 413 });

// The body's text, or the 413 a body over `maxBytes` gets.
export async function readReportBody(
  request: Request,
  maxBytes: number,
): Promise<string | Response> {
  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) return payloadTooLarge();
  const text = await request.text();
  return new TextEncoder().encode(text).byteLength > maxBytes ? payloadTooLarge() : text;
}

// The body as JSON, or null for text that is not: the parsers refuse both alike.
export function parseReportJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}
