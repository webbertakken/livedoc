// /api/home — Explorer Home's data (docs/specs/013-workspace/explorer-home.md;
// docs/specs/013-workspace/explorer-home.md).
//
// GET /api/home  -> HomeResponse: Jump back in and Recent activity
//
// Read-only. Hybrid identity like the rest of the api: guests get their own Home, keyed to their
// guest id. Opens are recorded on the tab read, not here (routes/document-subresource-routes.ts).

import { isCallerLimited } from '../caller-limit';
import {
  HOME_RECENT_ACTIVITY_ACTION_MAX,
  HOME_RECENT_ACTIVITY_DAYS,
  type HomeRejection,
  type HomeResponse,
} from '@livedoc/api-schema';
import { readJumpBackIn, readMe, readRecentActivityRows } from '../db/home';
import { getScopeState, markScopeSeen } from '../db/timeline';
import { isNewVisit } from '../timeline/seen';
import { groupRecentActivity } from '../home/recent-activity';
import { parseTimeZone } from '../home/local-day';
import { withPictureFor } from '../profile-picture-reader';
import { json, missingAuth, notFound, rateLimited } from '../responses';
import { userScope } from '../timeline';
import { withVisitHandles } from '../auth/read-only-caller';
import { readsCountAsOwners, type RouteContext } from './context';
import { DAY_MS } from '@livedoc/items';

function rejected(reason: HomeRejection): Response {
  console.warn(`home: rejected reason=${reason}`);
  return json({ error: reason }, { status: 400 });
}

export async function handleHome(ctx: RouteContext): Promise<Response> {
  const { request, env, url, segments, resolveOwner } = ctx;
  if (segments[1] !== 'home') return notFound();
  const personId = resolveOwner();
  if (!personId) return missingAuth();
  if (request.method !== 'GET' || segments.length !== 2) return notFound();

  if (await isCallerLimited(ctx, env.HOME_RATE_LIMITER, { name: 'home', id: personId })) {
    console.warn('home: rate-limited');
    return rateLimited();
  }

  const timeZone = parseTimeZone(url.searchParams.get('tz'));
  if (timeZone === null) return rejected('tz_invalid');
  const now = Date.now();

  const scope = userScope(personId);
  const [scopeState, set, rows, me] = await Promise.all([
    getScopeState(env, scope),
    readJumpBackIn(env, personId, now),
    readRecentActivityRows(env, personId, now, {
      since: now - HOME_RECENT_ACTIVITY_DAYS * DAY_MS,
      limit: HOME_RECENT_ACTIVITY_ACTION_MAX,
    }),
    readMe(env, personId),
  ]);
  if (rows.length >= HOME_RECENT_ACTIVITY_ACTION_MAX) {
    console.warn(`home: recent-activity-capped max=${HOME_RECENT_ACTIVITY_ACTION_MAX}`);
  }
  const shown = rows.map((row) => ({ ...row, actor: withPictureFor(ctx, row.actor) }));
  const recentActivity = withVisitHandles(
    ctx,
    groupRecentActivity(shown, timeZone, { id: personId, ids: me }),
    (d) => d.documentId,
  );
  // Most used, then recent: the view merges this browser's local documents in by the same rule.
  const jumpBackIn = withVisitHandles(ctx, [...set.mostUsed, ...set.recent], (d) => d.documentId);

  // Viewing Home is having looked (docs/specs/013-workspace/explorer-home.md "Unread"): the
  // Timeline's unread mark moves by the Timeline's own visit rule, after the read has captured it.
  const lastSeenAt = scopeState?.lastSeenAt ?? null;
  if (isNewVisit(lastSeenAt, now) && readsCountAsOwners(ctx)) {
    ctx.waitUntil?.(
      markScopeSeen(env, scope)
        .then(() => console.info('home: seen-marked'))
        .catch((err) => console.error('home: seen-mark-failed', err)),
    );
  }

  console.info(
    `home: read jump=${jumpBackIn.length} used=${set.mostUsed.length} recent=${set.recent.length} groups=${recentActivity.length} actions=${rows.length}`,
  );
  const body: HomeResponse = { jumpBackIn, recentActivity, lastSeenAt };
  return json(body);
}
