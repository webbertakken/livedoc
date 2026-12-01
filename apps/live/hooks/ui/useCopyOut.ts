'use client';

import { useOptionalEditorContext } from '@/app/document/[id]/EditorContext';

/** Whether this session may copy the document out (`can.copyOut`, docs/specs/013-workspace/copy-out.md): outside an
 *  editor (a surface mounted on its own, a test) it may. */
export function useCopyOut(): boolean {
  return useOptionalEditorContext()?.can.copyOut ?? true;
}
