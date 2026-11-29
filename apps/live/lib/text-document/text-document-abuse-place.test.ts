import { describe, expect, it } from 'vitest';
import { textDocumentAbusePlace } from './text-document-abuse-place';

// docs/specs/016-platform/abuse-reports.md "The form" step 1: where, in a text document: its link, the tab open and the
// selection's positions, never its words.

const scope = { ownerId: 'g-1', documentId: 'doc_1', tabId: 'tab-1', shareCode: 'VIEW' };
const link = 'https://docs.nu/document/doc_1?s=VIEW';

describe('textDocumentAbusePlace', () => {
  it('names the document, its link, the tab and a selection', () => {
    expect(textDocumentAbusePlace(scope, 'Notes', { from: 4, to: 19, empty: false }, link)).toEqual(
      {
        documentId: 'doc_1',
        link,
        shareCode: 'VIEW',
        tab: { id: 'tab-1', name: 'Notes' },
        selection: { from: 4, to: 19 },
      },
    );
  });

  it('has no selection for a caret or before the writing is bound', () => {
    expect(
      textDocumentAbusePlace(scope, 'Notes', { from: 4, to: 4, empty: true }, link).selection,
    ).toBeNull();
    expect(textDocumentAbusePlace(scope, 'Notes', null, link).selection).toBeNull();
  });

  it('names an unnamed tab as Untitled tab', () => {
    expect(textDocumentAbusePlace(scope, '  ', null, link).tab).toEqual({
      id: 'tab-1',
      name: 'Untitled tab',
    });
  });
});
