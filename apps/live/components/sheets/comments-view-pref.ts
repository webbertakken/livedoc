// How a spreadsheet's comment threads show (docs/specs/029-sheets/review.md "In the grid", D802): View › Comments'
// Minimise (their markers, a hover previewing the thread) or Hide (none), kept for the person in their browser.
import { debugLog } from '@/lib/debug-log';
import { browserChoice } from './browser-choice';

export type CommentsView = 'minimise' | 'hide';

const choice = browserChoice<CommentsView>(
  'livedoc:sheet-comments-view',
  ['minimise', 'hide'],
  'minimise',
);

export const commentsView = (): CommentsView => choice.read();

export function setCommentsView(view: CommentsView): void {
  debugLog('[spreadsheet] comments view', { view });
  choice.set(view);
}

export const useCommentsView = (): CommentsView => choice.use();

// For tests: forget the choice read so far.
export const resetCommentsView = (): void => choice.reset();
