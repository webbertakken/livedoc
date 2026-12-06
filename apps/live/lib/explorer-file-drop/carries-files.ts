import { DOCUMENT_DRAG_MIME } from '@/components/panels/explorer-drag-mime';

// Whether a drag carries files from the computer, as its types say while it is still over the page (its files are
// readable only on the drop). A drag carrying a LiveDoc document is never one, whatever else it carries: dragged by its
// picture, the browser adds the picture as a file (docs/specs/013-workspace/explorer-file-drop.md "Vocabulary").
export const carriesFiles = (event: Pick<DragEvent, 'dataTransfer'>): boolean => {
  const types = [...(event.dataTransfer?.types ?? [])];
  return types.includes('Files') && !types.includes(DOCUMENT_DRAG_MIME);
};

/** The drag's data when it carries files, else null. */
export const filesTransfer = (event: Pick<DragEvent, 'dataTransfer'>): DataTransfer | null =>
  carriesFiles(event) ? event.dataTransfer : null;
