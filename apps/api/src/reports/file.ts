// Filing a report from the worker (docs/specs/016-platform/bug-reports.md "Filing" step 5,
// docs/specs/016-platform/abuse-reports.md "Filing" step 5): its kind's configured board, checked in D1 before its
// room is asked (so an unknown id never wakes a room), then the room's write. Every way it can fail is a reason to
// store the report, never an error the sender sees.
import { typesOf } from '@livedoc/items';
import { getDocument } from '../db';
import { documentRoom } from '../document-room/document-client';
import type { Env } from '../types';
import { REPORT_KINDS, type ReportFileOutcome, type RoomReport } from './report-kinds';

export async function fileReport(env: Env, report: RoomReport): Promise<ReportFileOutcome> {
  const kind = REPORT_KINDS[report.kind];
  const board = kind.board(env);
  if (!board) return { filed: false, reason: 'unconfigured' };
  const doc = await getDocument(env, board.documentId);
  if (!doc) return { filed: false, reason: 'document_missing' };
  if (!kind.findType(typesOf(doc.itemTypes))) return { filed: false, reason: 'type_missing' };
  try {
    return await documentRoom(env, board.documentId).fileReport(board.tabId, report);
  } catch (error) {
    console.error(`${kind.log} room.failed`, { error: String(error) });
    return { filed: false, reason: 'room_unavailable' };
  }
}
