// Whether a drag carries files from the computer, as its types say while it is still over the page (its files are
// readable only on the drop).
export const carriesFiles = (event: Pick<DragEvent, 'dataTransfer'>): boolean =>
  [...(event.dataTransfer?.types ?? [])].includes('Files');
