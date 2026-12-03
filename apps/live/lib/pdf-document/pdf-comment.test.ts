// docs/specs/035-pdf-documents/comments.md "Anchors": commenting on selected text makes a highlight in the comment
// colour and begins its thread, one step of the person's undo.
import { describe, expect, it } from 'vitest';
import type { BlobKey } from '@livedoc/document';
import { PageName, PdfLiveChanges, PdfThreads } from '@livedoc/pdf-documents';
import { addCommentedHighlight, COMMENT_LOOK } from './pdf-comment';
import { pdfUndo } from './pdf-undo';

const WHERE = { page: PageName.ofObject(3), stored: { blob: 'a'.repeat(64) as BlobKey, pages: 2 } };
const SELECTION = { text: 'words', quads: [[72, 716, 300, 716, 72, 700, 300, 700]] as const };
const BY = { author: 'Ada', authorKey: 'k-ada', now: 5, id: 'm1' };
const COMMENT = {
  id: 'c1',
  text: 'Why?',
  at: 5,
  author: { key: 'k-ada', name: 'Ada', colour: '#123' },
};

describe('addCommentedHighlight', () => {
  it('makes the highlight in the comment colour and its thread, one undo step taking back both', () => {
    const doc = PdfLiveChanges.load();
    const undo = pdfUndo(doc);
    const made = undo.step({ page: WHERE.page }, () =>
      addCommentedHighlight(doc, WHERE, SELECTION, BY, COMMENT),
    );
    expect(made.ok && made.mark).toMatchObject({ id: 'm1', kind: 'highlight', ...COMMENT_LOOK });
    expect(PdfThreads.read(doc)).toEqual([
      { mark: 'm1', resolved: false, comments: [COMMENT], states: [] },
    ]);
    undo.undo();
    expect(PdfLiveChanges.marks(doc)).toEqual([]);
    expect(PdfThreads.read(doc)).toEqual([]);
  });

  it('begins no thread where no highlight is made', () => {
    const doc = PdfLiveChanges.load();
    const made = addCommentedHighlight(doc, WHERE, { text: '', quads: [] }, BY, COMMENT);
    expect(made).toEqual({ ok: false, reason: 'no_text' });
    expect(PdfThreads.read(doc)).toEqual([]);
  });
});
