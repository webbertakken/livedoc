import { describe, expect, it } from 'vitest';
import { NO_FILE_STORAGE_COPY } from '@/lib/blob-store/no-file-storage';
import { pdfDocumentRefusal } from './pdf-document-refusal';

// docs/specs/013-workspace/new-document-menu.md "PDF document without file storage" (D852).
describe('pdfDocumentRefusal', () => {
  it('refuses a PDF document kept on LiveDoc where the host stores no files', () => {
    expect(pdfDocumentRefusal(false, 'livedoc')).toBe(NO_FILE_STORAGE_COPY);
  });

  it('offers a PDF document kept in This Browser whatever the host stores', () => {
    expect(pdfDocumentRefusal(false, 'browser')).toBeNull();
  });

  it('offers it where the host stores files', () => {
    expect(pdfDocumentRefusal(true, 'livedoc')).toBeNull();
  });

  it('offers it until the host answers', () => {
    expect(pdfDocumentRefusal(null, 'livedoc')).toBeNull();
  });

  it('offers it until where it is kept is known', () => {
    expect(pdfDocumentRefusal(false, null)).toBeNull();
  });
});
