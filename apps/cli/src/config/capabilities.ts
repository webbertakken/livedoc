// What a host offers (CLI8): from GET <host>/api/capabilities, cached an hour per
// profile. An absent field reads as the older worker meant it.
//
// Others may write the cache: a build server hands it from branch to branch, a container mounts it. So where a
// sign-in goes is never taken from there: the host says it, or it is the host's own origin.

import type { CapabilitiesResponse } from '@livedoc/api-schema';
import type { DebugLog } from '../debug';
import type { CliIo } from '../io';
import { CliError } from '../output/cli-error';
import { EXIT } from '../output/exit-codes';
import { cacheDir } from './paths';
import type { Profile } from './profiles';

export const CAPABILITIES_CACHE_TTL_MS = 3_600_000;

type HostCapabilities = {
  apiBase: string;
  authEnabled: boolean;
  // Where a sign-in is made; only the host's own answer names it (`askCapabilities`).
  oauthIssuer?: string;
  minVersion?: string;
  // The document format the host stores; absent from an older worker.
  documentFormat?: number;
};

type CacheEntry = { fetchedAt: number; host: string; capabilities: CapabilitiesResponse };

// The cached entry for this host; null when absent, unreadable or another host's.
function readCache(text: string | null, host: string): CacheEntry | null {
  if (text === null) return null;
  try {
    const entry = JSON.parse(text) as CacheEntry;
    const holdsAnswer = typeof entry.capabilities === 'object' && entry.capabilities !== null;
    return entry.host === host && typeof entry.fetchedAt === 'number' && holdsAnswer ? entry : null;
  } catch {
    return null;
  }
}

function isFresh(entry: CacheEntry, now: number): boolean {
  const age = now - entry.fetchedAt;
  return age >= 0 && age < CAPABILITIES_CACHE_TTL_MS;
}

// Whether every request to this api base goes to the host itself.
function isAtHost(host: string, apiBase: string | undefined): boolean {
  if (apiBase === undefined) return true;
  return URL.canParse(apiBase) && new URL(apiBase).origin === new URL(host).origin;
}

const cachePath = (io: CliIo, profile: Profile) =>
  `${cacheDir(io)}/capabilities/${encodeURIComponent(profile.name)}.json`;

function of(host: string, caps: CapabilitiesResponse): HostCapabilities {
  return {
    apiBase: caps.apiBase ?? `${host}/api`,
    authEnabled: caps.authEnabled ?? false,
    ...(caps.oauthIssuer ? { oauthIssuer: caps.oauthIssuer } : {}),
    ...(caps.cli?.minVersion ? { minVersion: caps.cli.minVersion } : {}),
    ...(typeof caps.documentFormat === 'number' ? { documentFormat: caps.documentFormat } : {}),
  };
}

export async function loadCapabilities(
  io: CliIo,
  profile: Profile,
  log: DebugLog,
): Promise<HostCapabilities> {
  const cached = readCache(await io.files.read(cachePath(io, profile)), profile.host);
  const isUsable = cached !== null && isFresh(cached, io.now());
  if (isUsable && isAtHost(profile.host, cached.capabilities.apiBase)) {
    log('capabilities hit');
    return of(profile.host, { ...cached.capabilities, oauthIssuer: undefined });
  }
  log(`capabilities ${isUsable ? 'elsewhere' : cached ? 'stale' : 'miss'}`);
  return askCapabilities(io, profile, log);
}

// The host's own answer, kept for the commands that follow.
export async function askCapabilities(
  io: CliIo,
  profile: Profile,
  log: DebugLog,
): Promise<HostCapabilities> {
  // Network failures surface through failureOf as exit 7.
  const res = await io.fetch(new Request(`${profile.host}/api/capabilities`));
  if (!res.ok)
    throw new CliError({
      exit: EXIT.failure,
      code: 'server',
      message: `${profile.host} failed (HTTP ${res.status})`,
      hint: 'retry shortly',
    });
  const capabilities: unknown = await res.json().catch(() => null);
  if (typeof capabilities !== 'object' || capabilities === null)
    throw new CliError({
      exit: EXIT.failure,
      code: 'not_livedoc',
      message: `${profile.host} does not answer as a LiveDoc host`,
      hint: 'check the host: --host https://<your livedoc>',
    });
  const entry: CacheEntry = {
    fetchedAt: io.now(),
    host: profile.host,
    capabilities: capabilities as CapabilitiesResponse,
  };
  // The cache only saves a request: one that cannot be written (a read-only home) never fails the command.
  try {
    await io.files.mkdir(`${cacheDir(io)}/capabilities`, 0o700);
    await io.files.write(cachePath(io, profile), JSON.stringify(entry));
  } catch (err) {
    log(`capabilities unwritten ${String(err)}`);
  }
  return of(profile.host, entry.capabilities);
}
