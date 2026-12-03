import { describe, expect, it } from 'vitest';
import { notebookDocumentName } from './name';
import { editedSinceImportCopy, RM_REJECTION_COPY } from './rejections';

describe('notebookDocumentName', () => {
  it('collapses and caps the visible name', () => {
    expect(notebookDocumentName('  Meeting   notes ', undefined)).toBe('Meeting notes');
    expect(notebookDocumentName('x'.repeat(100), undefined).length).toBeLessThanOrEqual(60);
  });

  it('names a blank notebook after its created date', () => {
    expect(notebookDocumentName('  ', Date.UTC(2026, 10, 29, 12))).toBe(
      'reMarkable notebook, 29 Nov 2026',
    );
    expect(notebookDocumentName('', undefined)).toBe('reMarkable notebook');
  });
});

describe('rejection copy', () => {
  it('names the tabs edited since the import', () => {
    expect(editedSinceImportCopy(['Page 2', 'Page 3'])).toBe(
      'Edited in LiveDoc since its last import: Page 2, Page 3.',
    );
    expect(RM_REJECTION_COPY['no-notebooks']).toBe(
      'No reMarkable notebooks found. Pick a .rmdoc file.',
    );
  });
});
