'use client';

import { NewDocumentButton } from '../../new-document/NewDocumentButton';
import { useNewFolderHere } from '../../place-menu/useNewFolderHere';
import type { PaneModel } from '../../usePaneModel';

/** New, in a design's bar: a document in the place shown, and a folder where folders live, the person's or a team's. */
export function BarNew({ pane }: { pane: PaneModel }) {
  const newFolder = useNewFolderHere();
  if (!pane.newDocumentPlace) return null;
  return (
    <NewDocumentButton
      place={pane.newDocumentPlace}
      onCreateFolder={newFolder?.create}
      folderLabel={newFolder?.label}
    />
  );
}
