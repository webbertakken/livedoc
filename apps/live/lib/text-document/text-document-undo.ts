// A text document's undo (docs/specs/034-text-documents/live-editing-and-storage.md "Undo"): the person's own changes
// only (y-prosemirror's undo tracks the local origin), with typing within TEXT_DOCUMENT_UNDO_GROUP_MS one step. The
// document's styles, lists and page setup are on the same timeline: a change to them made with
// TEXT_DOCUMENT_STYLES_ORIGIN, TEXT_DOCUMENT_LISTS_ORIGIN or TEXT_DOCUMENT_PAGE_ORIGIN is undone with the rest, as is
// a suggestion accepted or rejected with TEXT_DOCUMENT_SUGGESTIONS_ORIGIN.
import { Plugin } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { UndoManager, type XmlFragment } from 'yjs';
import {
  defaultDeleteFilter,
  defaultProtectedNodes,
  yUndoPlugin,
  yUndoPluginKey,
  ySyncPluginKey,
} from 'y-prosemirror';
import { TEXT_DOCUMENT_UNDO_GROUP_MS, TextDocumentState } from '@livedoc/text-documents';
import { endOvertakenSteps } from './text-document-undo-overtaken';

/** The origin a person's change to the document's styles is made with, so undo takes it back. */
export const TEXT_DOCUMENT_STYLES_ORIGIN = Symbol('text-document-styles');
/** The origin a person's change to the page's setup is made with (page-layout.md "Page setup"). */
export const TEXT_DOCUMENT_PAGE_ORIGIN = Symbol('text-document-page');
/** The origin Accept and Reject settle a suggestion with, so undo takes it back (review.md "Suggestion cards"). */
export const TEXT_DOCUMENT_SUGGESTIONS_ORIGIN = Symbol('text-document-suggestions');
/** The origin a person's change to the document's lists is made with (lists.md "Making a list"). */
export const TEXT_DOCUMENT_LISTS_ORIGIN = Symbol('text-document-lists');

/**
 * A body's undo manager made to outlive its editor (live-editing-and-storage.md "Kept across tab switches"), tracking
 * what y-prosemirror's own tracks; handed to textDocumentUndoPlugins, it is its maker's to destroy. `mayEdit`: whether
 * the person may change the writing itself, not only suggest (text-document-undo-overtaken.ts).
 */
export function textDocumentUndoManager(body: XmlFragment, mayEdit: () => boolean): UndoManager {
  const undoManager = new UndoManager(body, {
    trackedOrigins: new Set([ySyncPluginKey]),
    deleteFilter: (item) => defaultDeleteFilter(item, defaultProtectedNodes),
    captureTransaction: (tr) => tr.meta.get('addToHistory') !== false,
  });
  endOvertakenSteps(undoManager, mayEdit);
  return undoManager;
}

/**
 * The body's undo, or with `story` a header's or footer's own (page-layout.md "Editing headers and footers"): its
 * writing alone, the document's styles, lists and page setup staying on the body's. With `undoManager`, the body's
 * held undo manager (textDocumentUndoManager), kept when the editor goes.
 */
export function textDocumentUndoPlugins({
  story = false,
  undoManager: held = null,
  mayEdit = () => true,
}: {
  story?: boolean;
  undoManager?: UndoManager | null;
  mayEdit?: () => boolean;
} = {}): Plugin[] {
  return [
    yUndoPlugin({ undoManager: held }),
    // The undo manager is made with the editor's state; its grouping and scope are set once the view holds it.
    new Plugin({
      view: (view) => {
        const undoManager = yUndoPluginKey.getState(view.state)?.undoManager;
        if (undoManager) undoManager.captureTimeout = TEXT_DOCUMENT_UNDO_GROUP_MS;
        if (undoManager && !held) endOvertakenSteps(undoManager, mayEdit);
        if (undoManager && !story) {
          undoManager.addToScope(TextDocumentState.stylesType(undoManager.doc));
          undoManager.addTrackedOrigin(TEXT_DOCUMENT_STYLES_ORIGIN);
          undoManager.addToScope(TextDocumentState.listsType(undoManager.doc));
          undoManager.addTrackedOrigin(TEXT_DOCUMENT_LISTS_ORIGIN);
          undoManager.addToScope(TextDocumentState.metaType(undoManager.doc));
          undoManager.addTrackedOrigin(TEXT_DOCUMENT_PAGE_ORIGIN);
          undoManager.addTrackedOrigin(TEXT_DOCUMENT_SUGGESTIONS_ORIGIN);
          // Accept all and Reject all reach every document tab: one undo takes back each tab's part (review.md
          // "Reviewing suggestions"). Only that origin writes other tabs from this editor.
          for (const tab of TextDocumentState.tabIds(undoManager.doc))
            undoManager.addToScope(TextDocumentState.tabBody(undoManager.doc, tab));
        }
        return {};
      },
    }),
  ];
}

/** Ends the undo step being gathered, so the change that follows is a step of its own. */
export function startUndoStep(view: EditorView): void {
  yUndoPluginKey.getState(view.state)?.undoManager.stopCapturing();
}

/**
 * Continues the undo step being gathered: the change that follows joins it, though a change kept out of undo (which
 * ends the step) came between. Only for a step made of the person's own changes, gathered moments ago.
 */
export function continueUndoStep(view: EditorView): void {
  const undoManager = yUndoPluginKey.getState(view.state)?.undoManager;
  if (undoManager) undoManager.lastChange = Date.now();
}
