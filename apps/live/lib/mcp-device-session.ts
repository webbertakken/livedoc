// The device sign-in page's trust boundary (docs/specs/015-api/cli.md, CLI36): which
// client a typed code belongs to, and handing it the token or a refusal. The code a person types is the only
// capability; the MCP answers the same "unknown" for an expired, used or never-issued code.

import {
  CLI_CLIENT_ID,
  RUNA_CLIENT_ID,
  normaliseTypedCode,
  formatTypedCode,
  isUserCode,
} from '@livedoc/api-schema';
import { MCP_ORIGIN } from './mcp-config';

// What a person typed, as the code the server knows, or null when it cannot be one.
export function userCodeOf(typed: string): string | null {
  const code = normaliseTypedCode(typed);
  return isUserCode(code) ? formatTypedCode(code) : null;
}

export async function fetchDeviceSession(
  userCode: string,
): Promise<{ clientName: string; clientId: string } | null> {
  try {
    const res = await fetch(`${MCP_ORIGIN}/oauth/device/session/${encodeURIComponent(userCode)}`);
    if (!res.ok) return null;
    const body: unknown = await res.json();
    const field = (name: string): unknown =>
      typeof body === 'object' && body !== null ? Reflect.get(body, name) : undefined;
    const clientName = field('clientName');
    const clientId = field('clientId');
    if (typeof clientName !== 'string' || !clientName) return null;
    // An MCP worker from before it named the client only ever started the CLI's sign-in.
    return {
      clientName,
      clientId: typeof clientId === 'string' && clientId ? clientId : CLI_CLIENT_ID,
    };
  } catch {
    return null;
  }
}

async function post(path: string, body: unknown): Promise<boolean> {
  try {
    const res = await fetch(`${MCP_ORIGIN}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export const completeDevice = (userCode: string, token: string, expiresAt: number | null) =>
  post('/oauth/device/complete', { userCode, token, ...(expiresAt ? { expiresAt } : {}) });

export const denyDevice = (userCode: string) => post('/oauth/device/deny', { userCode });

// What the device page says and counts for each built-in client signing in on a device
// (docs/specs/015-api/mcp-server.md §3).
export function deviceClient(clientId: string): { telemetryType: 'Cli' | 'Runa'; restart: string } {
  return clientId === RUNA_CLIENT_ID
    ? { telemetryType: 'Runa', restart: 'Start the sign-in again from Runa.' }
    : { telemetryType: 'Cli', restart: 'Run the sign-in again from your terminal.' };
}
