// Where a document made from another starts (docs/specs/034-text-documents/files-and-print.md "Make a copy",
// docs/specs/029-sheets/plan-links.md "Starts and tours"): a copy, and a spreadsheet made for a Plan document, in the
// editor and the api alike.

/**
 * The folder it starts in: the source's own folder for its owner, where that folder is one of theirs (`folders`, the
 * owner's own); else null, My Documents (or, for a spreadsheet, its default folder).
 */
export function defaultCopyFolder(source: {
  isOwner: boolean;
  teamId: string | null;
  folderId: string | null;
  folders: readonly { id: string }[];
}): string | null {
  const { isOwner, teamId, folderId, folders } = source;
  if (!isOwner || teamId !== null || folderId === null) return null;
  return folders.some((f) => f.id === folderId) ? folderId : null;
}
