// Whether a drag carries files from the computer, as its types say while it is still over the page (its files are
// readable only on the drop).
export const carriesFiles = (event: Pick<DragEvent, 'dataTransfer'>): boolean =>
  [...(event.dataTransfer?.types ?? [])].includes('Files');

/** The drag's data when it carries files, else null. */
export const filesTransfer = (event: Pick<DragEvent, 'dataTransfer'>): DataTransfer | null =>
  carriesFiles(event) ? event.dataTransfer : null;
