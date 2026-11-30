// Copy out (docs/specs/013-workspace/copy-out.md): downloading, printing, making a copy or copying to the clipboard.
// One check, for the api's doors and the editor's controls alike.

import type { AccessLevel } from './access-levels';

/** The refusal of a door that copies out, for a Viewer or a Participant while the document's setting is off. */
export const COPY_OUT_CLOSED = 'copy_out_closed';

/** Whether a session at `level` may copy the document out: an Editor always (the owner and a team member are Editors
 *  too); a Participant or a Viewer only while the document's `viewersCopyOut` setting is on. */
export function mayCopyOut(level: AccessLevel, viewersCopyOut: boolean): boolean {
  return level === 'edit' || viewersCopyOut;
}

/** `PUT /api/documents/:id/share-copy-out`. */
export type CopyOutRequest = { open: boolean };
