// /api/abuse-reports (docs/specs/016-platform/abuse-reports.md "Filing" step 1): only where the deployment takes abuse
// reports (404 not_enabled elsewhere), then POST a report.
import { takesAbuseReports } from '../reports/report-kinds';
import { json, methodNotAllowed, notFound } from '../responses';
import type { RouteContext } from '../routes/context';
import { submitAbuseReport } from './submit';

export async function handleAbuseReports(ctx: RouteContext): Promise<Response> {
  if (!takesAbuseReports(ctx.env)) {
    console.info('[abuse-reports] report.refused', { problem: 'not_enabled' });
    return json({ error: 'not_enabled' }, { status: 404 });
  }
  if (ctx.segments.length !== 2) return notFound();
  return ctx.request.method === 'POST' ? submitAbuseReport(ctx) : methodNotAllowed();
}
