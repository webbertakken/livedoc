'use client';

// Where a PDF tab's surface meets the editor (docs/specs/006-document/kinds-outside-the-canvas.md "The surface"): it
// reads the session from the editor and binds the tab's live changes to the document's room. The surface's code, the
// engine and its binary load only when a PDF tab is open. `readOnly`: the other pane of a split shows the pages live,
// in Viewing ("Side by side"). A PDF in This Browser has no room (docs/specs/035-pdf-documents/
// live-editing-and-storage.md "A PDF document in This Browser"): a sync or a Take Offline in place mounts the surface
// afresh on its new home.
import dynamic from 'next/dynamic';
import { useMemo } from 'react';
import type { Tab } from '@livedoc/document';
import { useEditorContext } from '@/app/document/[id]/EditorContext';
import { useEditorLines } from '@/components/chrome/lines/editor-lines-context';
import { useOfficeLock } from '@/hooks/editor/useOfficeLock';
import { useIsOfflineDocument } from '@/hooks/persistence/useIsOfflineDocument';
import { commenterOf } from '@/lib/office/review/office-commenter';
import { SURFACE_CODE } from '@/lib/surface-code';

const PdfDocumentSurface = dynamic(SURFACE_CODE.pdf, { ssr: false });

export function PdfDocumentHost({ tab, readOnly = false }: { tab: Tab; readOnly?: boolean }) {
  const ctx = useEditorContext();
  const { documentId, selfParticipant, sessionShareCode, can, documentName, roomRef } = ctx;
  // The document's own parts in the title row, for the editor's pane alone.
  const office = useEditorLines()?.office ?? null;
  const local = useIsOfflineDocument(documentId);
  const canReview = !readOnly && can.pdfReviews;
  // A locked tab is read and its marks commented on (docs/specs/006-document/locked-tabs.md): `can` lets nothing else
  // through.
  const lock = useOfficeLock(readOnly);
  const comments = canReview || lock !== null;
  // Who comments here (comments.md "How a thread is kept"): one value while the person and their key stay.
  const commenter = useMemo(
    () =>
      commenterOf({
        commentKey: can.commentKey,
        level: can.level,
        self: selfParticipant,
        local,
        readOnly: !comments,
      }),
    [can.commentKey, can.level, selfParticipant, local, comments],
  );
  // Who reads the comments, the emails a comment asks for (comments.md "Notifications"), and an Inbox row's thread on
  // this tab, for the editor's pane alone (inbox.md §1.8).
  const { accountId, commentMentions, threadArrival } = ctx;
  const notify = useMemo(
    () => ({
      onMentioned: commentMentions.notifyMentioned,
      onAssigned: commentMentions.notifyAssigned,
    }),
    [commentMentions.notifyMentioned, commentMentions.notifyAssigned],
  );
  const arrival = useMemo(
    () =>
      !readOnly && threadArrival?.tabId === tab.id
        ? { threadId: threadArrival.threadId, n: threadArrival.n }
        : null,
    [readOnly, threadArrival, tab.id],
  );
  if (!documentId) return null;
  // The key a mark made here carries (marks.md "Share roles"): the room ticket's, or in This Browser, where there is
  // no room, the person's own participant key.
  const authorKey = local ? (selfParticipant.key ?? null) : can.commentKey;
  return (
    <PdfDocumentSurface
      key={`${tab.id}:${local ? 'this-browser' : 'room'}`}
      home={local ? 'this-browser' : 'room'}
      scope={{
        ownerId: selfParticipant.id,
        documentId,
        tabId: tab.id,
        shareCode: sessionShareCode,
      }}
      documentName={documentName ?? ''}
      tabName={tab.name}
      // A session that may not change a PDF is drawn as a Viewer's (editing-modes.md "Share roles").
      level={canReview ? can.level : 'view'}
      canReview={canReview}
      lock={lock}
      author={selfParticipant.name}
      authorKey={authorKey}
      commenter={commenter}
      selfUserId={accountId ?? null}
      notify={notify}
      arrival={arrival}
      chrome={readOnly ? null : office}
      // A person is on one tab: the other pane of a split says nothing of where they are ("Presence").
      present={!readOnly}
      sequence={(op) => roomRef.current?.sequence(op) ?? Promise.resolve(false)}
      offer={(op) => roomRef.current?.offer(op) ?? Promise.resolve('unanswered')}
      documents={ctx.documentList}
    />
  );
}
