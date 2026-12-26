// The network a guest writes from (docs/specs/016-platform/kept-bytes.md "Guests"): a guest id costs nothing to make, so
// what guests add in a day counts for their network. It is written down when a guest first writes, for the triggers
// that count and for a document's room, which sees no network of its own; hashed with the host's guest key, so nobody
// reads an address back.
import { sha256Hex } from '@livedoc/api-schema';
import { guestKeySecret } from '../auth/guest-key';
import { clientIp, clientDayNetwork } from '../client-ip';
import type { Env } from '../types';

const DAY_MS = 86_400_000;
// How long a guest's network is kept: a room still open the day after counts for it.
export const GUEST_NETWORK_KEPT_MS = 2 * DAY_MS;

// What this isolate has written down already, so an autosave asks D1 nothing; forgotten whole when it is full.
const REMEMBERED_MAX = 5_000;
const remembered = new Map<string, string>();

// Another isolate may have written the same today: only a new network or a new day costs a write.
const RENEWED = `UPDATE SET network = excluded.network, seen_at = excluded.seen_at
      WHERE network IS NOT excluded.network OR seen_at <= excluded.seen_at - ${DAY_MS}`;

/**
 * Writes down the guest's network, once a day for each guest and network. An id that is not proven (a share link asks for
 * no signature) is written down where nothing is known of it, so nobody moves another guest to a network of theirs.
 */
export async function noteGuestNetwork(
  env: Env,
  request: Request,
  guest: { readonly id: string; readonly proven: boolean },
  now: number,
): Promise<void> {
  // No address: not behind Cloudflare, where there is no network to tell from another.
  const address = clientIp(request, '');
  if (!address) return;
  const network = clientDayNetwork(address);
  const noted = `${network} ${Math.floor(now / DAY_MS)}`;
  if (remembered.get(guest.id) === noted) return;
  const tag = (
    await sha256Hex(
      new TextEncoder().encode(`kept-bytes:network:v1:${guestKeySecret(env) ?? ''}:${network}`),
    )
  ).slice(0, 32);
  await env.DB.prepare(
    `INSERT INTO guest_networks (owner_id, network, seen_at) VALUES (?1, ?2, ?3)
     ON CONFLICT (owner_id) DO ${guest.proven ? RENEWED : 'NOTHING'}`,
  )
    .bind(guest.id, tag, now)
    .run();
  if (remembered.size >= REMEMBERED_MAX) remembered.clear();
  if (guest.proven) remembered.set(guest.id, noted);
}

/** Deletes the networks of guests who wrote nothing since `cutoff`, and the count of people who keep nothing. */
export async function deleteOldGuestNetworks(
  env: Pick<Env, 'DB'>,
  cutoff: number,
): Promise<number> {
  const [networks] = await env.DB.batch([
    env.DB.prepare('DELETE FROM guest_networks WHERE seen_at < ?').bind(cutoff),
    env.DB.prepare('DELETE FROM kept_owners WHERE bytes = 0'),
  ]);
  return networks?.meta.changes ?? 0;
}
