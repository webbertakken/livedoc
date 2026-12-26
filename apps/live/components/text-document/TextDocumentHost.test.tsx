// @vitest-environment jsdom
// docs/specs/034-text-documents/objects.md "Sharing": a new drawing is a new tab, so Insert > Drawing > New is for an
// Editor who may change the document's tabs; a link to one tab adds none, and finds New dimmed.
import { render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Tab } from '@livedoc/document';

const surface = vi.hoisted(() => ({ props: null as Record<string, unknown> | null }));
vi.mock('next/dynamic', () => ({
  default: () => (props: Record<string, unknown>) => {
    surface.props = props;
    return null;
  },
}));
const ctx = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock('@/app/document/[id]/EditorContext', () => ({ useEditorContext: () => ctx.value }));
vi.mock('@/components/chrome/lines/editor-lines-context', () => ({ useEditorLines: () => null }));
vi.mock('@/hooks/persistence/useIsOfflineDocument', () => ({ useIsOfflineDocument: () => false }));
vi.mock('./useEditorDrawingTabs', () => ({ useEditorDrawingTabs: () => null }));

const { TextDocumentHost } = await import('./TextDocumentHost');

const text: Tab = { id: 'w', name: 'Notes', kind: 'text-document', elements: [] };

function editor(isStructureReadOnly: boolean) {
  ctx.value = {
    documentId: 'D',
    selfParticipant: { id: 'me' },
    sessionShareCode: null,
    roomRef: { current: null },
    can: { textDocumentEdits: true, level: 'edit' },
    documentName: 'Plan',
    documentList: [],
    addDrawingTab: vi.fn(() => 'd1'),
    isStructureReadOnly,
    accountId: 'u-me',
    commentMentions: { notifyMentioned, notifyAssigned },
  };
}
const notifyMentioned = vi.fn();
const notifyAssigned = vi.fn();

beforeEach(() => {
  surface.props = null;
});

describe('TextDocumentHost', () => {
  it('lets an Editor who may add tabs make a new drawing', () => {
    editor(false);
    render(<TextDocumentHost tab={text} />);
    expect(typeof surface.props?.createDrawing).toBe('function');
  });

  it('makes none on a link to one tab, which adds no tabs', () => {
    editor(true);
    render(<TextDocumentHost tab={text} />);
    expect(surface.props?.createDrawing).toBeNull();
  });

  it('makes none in the read-only pane of a split', () => {
    editor(false);
    render(<TextDocumentHost tab={text} readOnly />);
    expect(surface.props?.createDrawing).toBeNull();
  });

  // review.md "Mentions": the reader's account reads For you; a comment's mentions reach the editor's notify.
  it('hands the surface the reader’s account and the editor’s mention notify', () => {
    editor(false);
    render(<TextDocumentHost tab={text} />);
    expect(surface.props?.mentions).toEqual({
      selfUserId: 'u-me',
      onMentioned: notifyMentioned,
      onAssigned: notifyAssigned,
    });
  });

  // inbox.md §1.8: an Inbox row's thread reaches the surface of its tab, in the editor's pane alone.
  it('hands an Inbox row’s thread to its own tab’s surface only', () => {
    editor(false);
    ctx.value.threadArrival = { tabId: 'w', threadId: 'th1', n: 2 };
    render(<TextDocumentHost tab={text} />);
    expect(surface.props?.arrival).toEqual({ threadId: 'th1', n: 2 });
    render(<TextDocumentHost tab={{ ...text, id: 'other' }} />);
    expect(surface.props?.arrival).toBeNull();
    render(<TextDocumentHost tab={text} readOnly />);
    expect(surface.props?.arrival).toBeNull();
  });

  // docs/specs/006-document/locked-tabs.md: a locked text document is read and commented on.
  describe('on a locked tab', () => {
    const toggle = vi.fn();
    const lockedFor = (level: 'edit' | 'participate' | 'view', isStructureReadOnly = false) => {
      editor(isStructureReadOnly);
      ctx.value.can = { textDocumentEdits: false, tabLocked: true, level, commentKey: 'k' };
      ctx.value.toggleActiveTabLock = toggle;
      render(<TextDocumentHost tab={text} />);
      return surface.props!;
    };

    it('takes no writing, still takes comments, and offers an Editor the unlock', () => {
      const props = lockedFor('edit');
      expect(props).toMatchObject({ canEdit: false, createDrawing: null, setFormat: null });
      expect(props.commenter).toMatchObject({ key: 'k' });
      (props.lock as { unlock: () => void }).unlock();
      expect(toggle).toHaveBeenCalledTimes(1);
    });

    it('tells a Participant and a visitor of one tab without offering it, and a Viewer nothing', () => {
      expect(lockedFor('participate').lock).toEqual({ unlock: null });
      expect(lockedFor('edit', true).lock).toEqual({ unlock: null });
      expect(lockedFor('view').lock).toBeNull();
    });
  });
});
