// A limit by the minute for whoever asks (docs/specs/016-platform/written-rows.md "Limits by the minute"): by the id he
// comes with and, for a guest, by his network too, since a new guest id costs nothing. The network's is many times a
// person's, so an office of guests does not meet it.
import { isAccountIdShape } from '@livedoc/api-schema';
import { clientIp, clientNetwork } from './client-ip';
import type { Env } from './types';

type Limiter = { limit: (input: { key: string }) => Promise<{ success: boolean }> };
type Asked = { env: Env; request: Request };

/**
 * Whether `id` is over `limiter`, or the network of a guest over its own. `name` keeps one use's count apart from
 * another's; `fetches` is for what makes the worker fetch from elsewhere. `asker` is who asks, where `id` is something
 * else, such as a document: a guest makes those for nothing too. An absent limiter stops nobody (self-host).
 */
export async function isCallerLimited(
  { env, request }: Asked,
  limiter: Limiter | undefined,
  {
    name,
    id,
    asker = id,
    fetches = false,
  }: { name: string; id: string; asker?: string | null; fetches?: boolean },
): Promise<boolean> {
  if (limiter && !(await limiter.limit({ key: name ? `${name}:${id}` : id })).success) return true;
  if (asker !== null && isAccountIdShape(asker)) return false;
  const networks = fetches ? env.GUEST_NETWORK_FETCH_RATE_LIMITER : env.GUEST_NETWORK_RATE_LIMITER;
  if (!networks) return false;
  const network = clientNetwork(clientIp(request));
  if ((await networks.limit({ key: `${name || 'write'}:${network}` })).success) return false;
  console.warn('[caller-limit] network', { name: name || 'write' });
  return true;
}
