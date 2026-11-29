// The abuse report limit (docs/specs/016-platform/abuse-reports.md "Filing" step 2, D668): the binding, 3 a minute,
// asked per network and again per notifier when the request names one; over either, throttled. Without the binding
// no limit, logged: a notice of illegal content is worth more than a perfect count.
import { clientIp, clientNetwork } from '../client-ip';
import type { RouteContext } from '../routes/context';

// The binding's period, which is what a throttled notifier waits.
export const ABUSE_REPORT_RETRY_AFTER_SECONDS = 60;

export async function abuseReportAllowed(
  ctx: RouteContext,
  notifierId: string | null,
): Promise<boolean> {
  const limiter = ctx.env.ABUSE_REPORT_RATE_LIMITER;
  if (!limiter) {
    console.info('[abuse-reports] rate.unlimited');
    return true;
  }
  const keys = [`abuse-ip:${clientNetwork(clientIp(ctx.request))}`];
  if (notifierId) keys.push(`abuse-owner:${notifierId}`);
  for (const key of keys) {
    const { success } = await limiter.limit({ key });
    if (!success) {
      console.info('[abuse-reports] rate.limited', { by: key.slice(0, key.indexOf(':')) });
      return false;
    }
  }
  return true;
}
