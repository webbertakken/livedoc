import {
  AI_DAILY_LIMIT_ERROR,
  FEATURE_OFF_ERROR,
  type AiDailyLimitResponse,
} from '@livedoc/api-schema';
import {
  forbidden,
  json,
  methodNotAllowed,
  missingAuth,
  rateLimited,
  signInRequired,
} from '../responses';
import { clientRateKey } from '../client-ip';
import { aiDailyCaps, takeAiDailyAllowance, type AiCaller } from '../ai-daily-allowance';
import { resolveAiProvider, type AiFeature } from '../ai-provider';
import type { RouteContext } from './context';

// May this caller use the model at all? (docs/specs/007-editor/ai-assistance.md.)
//
// Lifted out of `handleAi` verbatim when a SECOND model route arrived (the
// event-storming photo reader, docs/specs/021-event-storming/event-storming.md Phase 8). One answer to "who may spend
// the operator's model budget", not two that drift — and the order matters as
// much as the checks: the origin allow-list runs BEFORE auth so a third-party
// site cannot even probe the endpoint for state, and the rate limiter and the
// daily allowance run last so a refused caller never consumes anyone's budget.
//
// Returns the Response to send, or null when the caller is admitted.
export async function aiGate(ctx: RouteContext, feature: AiFeature): Promise<Response | null> {
  const { request, env } = ctx;

  // No usable provider for this feature: no key, or a half-configured generic
  // (ai-provider.ts logs which). Same answer either way: this deployment does
  // not do AI.
  if (!resolveAiProvider(env, feature))
    return json({ error: FEATURE_OFF_ERROR.ai }, { status: 503 });

  // Origin allow-list (docs/specs/007-editor/ai-assistance.md). Optional: unset accepts any Origin, matching
  // the historical OSS self-host story. When set, the request's Origin must
  // match one of the comma-separated entries exactly — case-sensitive against
  // the raw header, because every modern browser sends a canonical lower-case
  // scheme + host and we want a strict deny default.
  if (env.AI_ALLOWED_ORIGINS && env.AI_ALLOWED_ORIGINS.length > 0) {
    const allowed = env.AI_ALLOWED_ORIGINS.split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    const origin = request.headers.get('Origin');
    if (!origin || !allowed.includes(origin)) {
      return forbidden('origin_not_allowed');
    }
  }

  // Session-only gate (docs/specs/007-editor/ai-assistance.md). When AI_REQUIRE_ACCOUNT="true", reject the
  // X-Owner-Id guest path so an attacker can't mint fresh per-request UUIDs to
  // drain the operator's model budget. Opt-in, so an OSS self-host that runs no
  // sign-in at all keeps the feature usable.
  if (env.AI_REQUIRE_ACCOUNT === 'true' && ctx.sessionAccountId == null) {
    return signInRequired();
  }

  if (!ctx.resolveOwner()) return missingAuth();

  if (request.method !== 'POST') return methodNotAllowed();

  const ip = clientRateKey(request, 'unknown');
  if (env.AI_RATE_LIMITER) {
    const { success } = await env.AI_RATE_LIMITER.limit({ key: ip });
    if (!success) return rateLimited();
  }

  // The daily allowance (docs/specs/007-editor/ai-assistance.md "Daily allowance"): a verified account by its id,
  // a guest by its address, never by the owner id it mints for free.
  const caller: AiCaller = ctx.verifiedAccountId
    ? { kind: 'account', id: ctx.verifiedAccountId }
    : { kind: 'ip', key: ip };
  const allowance = await takeAiDailyAllowance(env, aiDailyCaps(env), caller, Date.now());
  if (!allowance.ok) {
    console.warn('[ai-quota] refused', { feature, limit: allowance.limit });
    const body: AiDailyLimitResponse = { error: AI_DAILY_LIMIT_ERROR, limit: allowance.limit };
    return json(body, { status: 429 });
  }

  return null;
}
