// An agent's changes to a text document (docs/specs/034-text-documents/agents-and-sync.md "Writing").
export { parseTextOps, TEXT_OP_USAGE } from './parse';
export {
  AGENT_TEXT_ORIGIN,
  applyTextChangeset,
  type TextChangesetApplied,
  type TextChangesetInput,
  type TextChangesetRefused,
} from './apply';
export { revertTextChangeset } from './revert';
export { applyFileChangeset, type FileChangesetInput } from './file-changeset';
export * from './text-ops';
export { mergeFileText, type FileMergeInput, type FileMerged } from './file-merge';
export { mergeNoteText, type MergeConflict, type MergeConflictKind } from './merge-notes';
export { UNAPPLIED_KINDS, type UnappliedChange, type UnappliedKind } from './unapplied-changes';
export { mediaIdentity } from './merge-objects';
export { mergeSequences, type MergeChunk, type MergeRange } from './merge-sequences';
