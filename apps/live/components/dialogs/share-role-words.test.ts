// docs/specs/013-workspace/share-roles.md "Share links": each role's line is in the words of the kinds the pass opens,
// a family's where they share one, else the general words.
import { describe, expect, it } from 'vitest';
import { roleWordsFor } from './share-role-words';

describe('roleWordsFor', () => {
  it('keeps the board’s words for a drawing, a tab with no kind among them', () => {
    expect(roleWordsFor([{ kind: 'diagram' }, {}, { kind: 'event-storming' }]).participate).toBe(
      "Adds stickies, writes and votes. Can't reshape the board.",
    );
  });

  it('gives a text document, a spreadsheet and a PDF their own words, never the board’s', () => {
    expect(roleWordsFor([{ kind: 'text-document' }]).participate).toBe(
      "Comments and suggests changes. Can't edit the text.",
    );
    expect(roleWordsFor([{ kind: 'sheet' }]).edit).toBe(
      'Edits cells, formats and sheets with you in real time.',
    );
    expect(roleWordsFor([{ kind: 'pdf' }])).toEqual({
      edit: 'Edits pages and reviews with you in real time.',
      participate: "Marks, comments, fills in and signs. Can't change the pages.",
      view: "Reads, finds and copies text. Can't mark or comment.",
    });
    for (const kind of ['text-document', 'sheet', 'pdf'])
      expect(Object.values(roleWordsFor([{ kind }])).join(' ')).not.toMatch(/board|stickies|vote/);
  });

  it('gives the general words to other kinds, to tabs of several families and to none', () => {
    const general = roleWordsFor([{ kind: 'dashboard' }]);
    expect(general.view).toBe("Reads along. Can't change a thing.");
    expect(roleWordsFor([{ kind: 'pdf' }, { kind: 'sheet' }])).toEqual(general);
    expect(roleWordsFor([])).toEqual(general);
  });
});
