import { describe, expect, it } from 'vitest';
import { officeAbusePlace } from './office-place';

// docs/specs/016-platform/abuse-reports.md "Where", "The form" step 1: where, in any office kind: its link, the tab
// open and, in a text document, the selection's positions, never its words.

const scope = { ownerId: 'g-1', documentId: 'doc_1', tabId: 'tab-1', shareCode: 'VIEW' };
const link = 'https://docs.nu/document/doc_1?s=VIEW';

describe('officeAbusePlace', () => {
  it('names the document, its link, the tab and a selection', () => {
    expect(officeAbusePlace(scope, 'Notes', link, { from: 4, to: 19, empty: false })).toEqual({
      documentId: 'doc_1',
      link,
      shareCode: 'VIEW',
      tab: { id: 'tab-1', name: 'Notes' },
      selection: { from: 4, to: 19 },
    });
  });

  it('has no selection for a caret, before the writing is bound, or in a kind with none', () => {
    expect(
      officeAbusePlace(scope, 'Notes', link, { from: 4, to: 4, empty: true }).selection,
    ).toBeNull();
    expect(officeAbusePlace(scope, 'Notes', link, null).selection).toBeNull();
    expect(officeAbusePlace(scope, 'Budget', link).selection).toBeNull();
  });

  it('names an unnamed tab as Untitled tab', () => {
    expect(officeAbusePlace(scope, '  ', link).tab).toEqual({ id: 'tab-1', name: 'Untitled tab' });
  });
});
