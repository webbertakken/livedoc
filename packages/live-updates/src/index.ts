export { touchedRoots, type TouchedRoots } from './touched-roots';
export { changesThreadsAlone } from './threads-alone';
export {
  byFirstComment,
  COMMENT_TEXT_MAX,
  CommentThreads,
  REACTION_EMOJI_MAX,
  REACTIONS_MAX,
  THREAD_COMMENTS_MAX,
  type CommentThreadBody,
  type CommentThreadsRoot,
  type LiveThread,
} from './comment-threads';
export { ownComment, ownThreadChange, ownThreadStart } from './comment-thread-owners';
export { ThreadPlaces } from './thread-places';
export { deleteRange, VersionSnapshots, type DeleteSet } from './versions/version-snapshots';
export {
  deletedShare,
  deletionsOfUpdate,
  structsOf,
  withoutDeletedContent,
  type Struct,
} from './without-deleted-content';
export { STACK_ITEM_FIELDS, UndoSteps, type UndoStep } from './versions/undo-step';
export { LivePast } from './live-past';
export { CopiedThreads, WHOLE_REVIEW, type CopiedReviewChoice } from './copied-threads';
export {
  CarriedUpdates,
  type Carried,
  type CarriedPlace,
  type CarriedValue,
  type ClockRange,
} from './carried-updates';
export { lostItems, lostWriting } from './lost-writing';
export {
  changeEnds,
  heldJustSo,
  isHeldOtherwise,
  overlapsHeld,
  readChanges,
  type ChangesRead,
} from './change-ids/held-changes';
