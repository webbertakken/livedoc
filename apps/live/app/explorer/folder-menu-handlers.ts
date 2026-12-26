import type { FolderActionBundle } from './explorer-view-props';

// The page's action bundle, as the shared menu's optional handlers.
export function menuHandlers(actions: FolderActionBundle) {
  return {
    onRename: actions.rename,
    onNewSubfolder: actions.newSubfolder,
    onMove: actions.move,
    onDelete: actions.delete,
    defaults: actions.defaults,
    syncToRemarkable: actions.syncToRemarkable,
  };
}
