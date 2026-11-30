// A spreadsheet's activity (docs/specs/029-sheets/settings.md "Activity Dashboard"):
//   GET /api/documents/<id>/workbook/activity   who edited, by their last edit, and when the kept history starts
// Editors only, never on a tab-scoped link, as the versions are (sheet-store.md "The history's api").
import { json, methodNotAllowed } from '../responses';
import { readSheetActivity } from '../sheet-history/activity';
import type { DocumentRouteContext } from './context';
import { historyEditor } from './sheet-route-kit';

/** The activity's route, or null for a path that is not its. */
export async function handleWorkbookActivityRoute(
  ctx: DocumentRouteContext,
): Promise<Response | null> {
  const { segments, request } = ctx;
  if (segments.length !== 5 || segments[3] !== 'workbook' || segments[4] !== 'activity')
    return null;
  if (request.method !== 'GET') return methodNotAllowed();
  const documentId = segments[2]!;
  const caller = await historyEditor(ctx, documentId);
  if (caller instanceof Response) return caller;
  const body = await readSheetActivity(ctx.env, documentId);
  console.info('[sheet-history] activity read', {
    documentId,
    editors: body.editors.length,
    trimmed: body.keptFrom !== null,
  });
  return json(body);
}
