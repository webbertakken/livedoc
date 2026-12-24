// What one socket is told when a share link changes (docs/specs/013-workspace/tab-scoped-share-links.md "Rescoping").
// The op names the link by its code, and a rescoped link stays live, so the code is a credential: only the sessions
// that link admitted hear of it, and one that may only read hears the visit handle it holds instead.

import { visitHandle } from './auth/read-only-caller';

/** Share-link ops, which end the sessions their code admitted. */
const SHARE_LINK_OPS: ReadonlySet<unknown> = new Set(['share-revoked', 'share-rescoped']);

export type ShareLinkOp = { kind: 'share-revoked' | 'share-rescoped'; code: string };

export function isShareLinkOp(op: unknown): op is ShareLinkOp {
  if (typeof op !== 'object' || op === null) return false;
  const { kind, code } = op as { kind?: unknown; code?: unknown };
  return SHARE_LINK_OPS.has(kind) && typeof code === 'string';
}

type Admitted = {
  shareCode?: string | null;
  workbenchPairing?: string | null;
  documentId?: string | null;
};

/** The op as this session hears it, or null to withhold it. */
export function linkOpFor(
  op: ShareLinkOp,
  admitted: Admitted | null,
  viewer: boolean,
): ShareLinkOp | null {
  if (admitted?.shareCode !== op.code) return null;
  if (!viewer || !admitted.workbenchPairing) return op;
  return admitted.documentId ? { ...op, code: visitHandle(admitted.documentId) } : null;
}
