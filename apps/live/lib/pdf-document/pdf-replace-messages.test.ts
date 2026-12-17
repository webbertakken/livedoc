// docs/specs/035-pdf-documents/editing-text.md "Find and replace": the message of a Replace all and the faces notice,
// counted once.
import { describe, expect, it } from 'vitest';
import { pdfReplacedMessage, pdfReplaceFacesNotices } from './pdf-replace-messages';
import { PDF_FONT_NOTICE_NONE } from './usePdfFontNotice';

const NONE = { scans: 0, pictures: 0, unreadable: 0, full: 0 };

describe('what Replace all says', () => {
  it('counts the matches replaced, or says there were none', () => {
    expect(pdfReplacedMessage(14, NONE)).toBe('Replaced 14 matches.');
    expect(pdfReplacedMessage(1, NONE)).toBe('Replaced 1 match.');
    expect(pdfReplacedMessage(12_000, NONE)).toBe('Replaced 12,000 matches.');
    expect(pdfReplacedMessage(0, NONE)).toBe('No matches to replace.');
  });

  it('counts what it skipped, by why', () => {
    expect(pdfReplacedMessage(3, { scans: 2, pictures: 1, unreadable: 1, full: 1 })).toBe(
      'Replaced 3 matches. 2 scanned pages were skipped. 1 text box drawn as pictures was skipped. ' +
        '1 text box that can’t be edited as text was skipped. 1 text box would be too full and was skipped.',
    );
    expect(pdfReplacedMessage(0, { scans: 1, pictures: 2, unreadable: 2, full: 2 })).toBe(
      'No matches to replace. 1 scanned page was skipped. 2 text boxes drawn as pictures were skipped. ' +
        '2 text boxes that can’t be edited as text were skipped. 2 text boxes would be too full and were skipped.',
    );
  });
});

describe('the faces notice', () => {
  it('names each face once, with the replacements that need one', () => {
    expect(pdfReplaceFacesNotices({ replacements: 14, families: ['Arimo'], none: false })).toEqual([
      '14 replacements use Arimo.',
    ]);
    expect(
      pdfReplaceFacesNotices({ replacements: 1, families: ['Arimo', 'Tinos'], none: true }),
    ).toEqual(['1 replacement uses Arimo and Tinos.', PDF_FONT_NOTICE_NONE]);
    expect(pdfReplaceFacesNotices({ replacements: 0, families: [], none: false })).toEqual([]);
  });
});
