// Copy out (docs/specs/013-workspace/copy-out.md): the doors that serve a document's content as a file or a copy refuse
// a Viewer or a Participant while the document's setting is off. Asked after the door's own read gate: the setting is
// read first, so with it on (the default) nobody pays for a second access check.

import { COPY_OUT_CLOSED, mayCopyOut } from '@livedoc/api-schema';
import type { DocumentGrant } from '../auth/document-access';
import { readViewersCopyOut } from '../db';
import { json } from '../responses';
import { gateGrant, type RouteContext } from './context';

/** The door's name in the refusal's log line. */
export type CopyOutRoute = 'text-document-file' | 'workbook-file' | 'document-copy';

/** `null` when the caller may copy the document out; else the refusal, logged. `doc.viewersCopyOut` is the setting when
 *  the door already read it with the document; `known` the grant it already resolved. No grant is refused: fail closed. */
export async function refuseCopyOut(
  ctx: RouteContext,
  doc: { id: string; ownerId: string; teamId: string | null; viewersCopyOut?: boolean },
  route: CopyOutRoute,
  known?: Pick<DocumentGrant, 'role'>,
): Promise<Response | null> {
  if (doc.viewersCopyOut ?? (await readViewersCopyOut(ctx.env, doc.id))) return null;
  const grant = known ?? (await gateGrant(ctx, doc.id, doc.ownerId, doc.teamId));
  if (grant && mayCopyOut(grant.role, false)) return null;
  console.info(
    `[copy-out] refused documentId=${doc.id} route=${route} level=${grant?.role ?? 'none'}`,
  );
  return json(
    {
      error: COPY_OUT_CLOSED,
      message: "This document's sharing turns downloading, printing and copying off for you.",
    },
    { status: 403 },
  );
}
