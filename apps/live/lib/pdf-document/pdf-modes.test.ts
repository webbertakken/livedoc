// docs/specs/035-pdf-documents/editing-modes.md: Editing is coming soon; the session's test-only switch alone makes it
// choosable, for the end-to-end tests of what it already holds.
import { describe, expect, it } from 'vitest';
import { editingTestSwitchSet, PDF_EDITING_TEST_SWITCH, PDF_MODES, pdfModes } from './pdf-modes';

const editing = (modes: typeof PDF_MODES) => modes.find((m) => m.mode === 'editing')!.status;

describe('pdfModes', () => {
  it('keeps Editing coming soon unless the test-only switch is set', () => {
    expect(editing(PDF_MODES)).toBe('comingSoon');
    expect(editing(pdfModes(false))).toBe('comingSoon');
    expect(editing(pdfModes(true))).toBe('built');
  });

  it('reads the switch from the session, as 1 alone, and never throws', () => {
    const storage = (value: string | null) => ({
      getItem: (key: string) => (key === PDF_EDITING_TEST_SWITCH ? value : null),
    });
    expect(editingTestSwitchSet(storage('1'))).toBe(true);
    expect(editingTestSwitchSet(storage('true'))).toBe(false);
    expect(editingTestSwitchSet(storage(null))).toBe(false);
    expect(editingTestSwitchSet(null)).toBe(false);
    expect(
      editingTestSwitchSet({
        getItem: () => {
          throw new Error('denied');
        },
      }),
    ).toBe(false);
  });
});
