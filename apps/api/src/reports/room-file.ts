// A report filed in its board's room (docs/specs/016-platform/bug-reports.md "Filing" step 5, "The Bug Tracker
// board"; docs/specs/016-platform/abuse-reports.md "Filing" step 5): the first live board on the configured tab that
// takes the kind's card type, a card in the column the kind picks (a bug report's first, a security issue's
// Security, docs/specs/016-platform/worker-issues.md "The issue card"; an abuse report's first) through the item
// store (the write a form response makes), relayed to everyone with the board open.
import { boardTakesType, readItemCreate, typesOf } from '@livedoc/items';
import { getDocument } from '../db';
import { documentRouteContext, NO_ONE_IDENTITY } from '../document-room/document-route';
import { boardsOnTab } from '../forms/form-tab';
import { createMany } from '../routes/item-routes';
import { relay } from '../routes/item-route-kit';
import type { DocumentEnv } from '../types';
import { REPORT_KINDS, type ReportFileOutcome, type RoomReport } from './report-kinds';

export async function fileReportInRoom(
  env: DocumentEnv,
  documentId: string,
  tabId: string,
  report: RoomReport,
  waitUntil: ((promise: Promise<unknown>) => void) | undefined,
): Promise<ReportFileOutcome> {
  const kind = REPORT_KINDS[report.kind];
  const doc = await getDocument(env, documentId);
  if (!doc) return { filed: false, reason: 'document_missing' };
  const types = typesOf(doc.itemTypes);
  const type = kind.findType(types);
  if (!type) return { filed: false, reason: 'type_missing' };
  const live = (await boardsOnTab(env, documentId, tabId)).filter((b) => !b.archive);
  if (live.length === 0) return { filed: false, reason: 'board_missing' };
  const board = live.find((b) => b.columns.length > 0 && boardTakesType(b, types, type.id));
  const status = board && kind.column(report, board.columns)?.status;
  if (!status) return { filed: false, reason: 'type_not_on_board' };

  const card = kind.card(report, type);
  const create = readItemCreate({ type: card.type, fields: card.fields, place: { status } });
  if (typeof create === 'string') {
    console.error(`${kind.log} card.unmade`, { rejection: create });
    return { filed: false, reason: 'board_busy' };
  }
  const ctx = documentRouteContext(
    env,
    new Request(`https://${kind.person.id}.internal/api/${kind.person.id}`, { method: 'POST' }),
    NO_ONE_IDENTITY,
    waitUntil,
  );
  const made = await createMany(ctx, { documentId, owner: kind.person.id }, [create], {
    by: kind.person,
  });
  if (made instanceof Response)
    return { filed: false, reason: made.status === 413 ? 'board_full' : 'board_busy' };
  relay(ctx, documentId, made.items, [], made.rev);
  return { filed: true, number: made.items[0]!.key };
}
