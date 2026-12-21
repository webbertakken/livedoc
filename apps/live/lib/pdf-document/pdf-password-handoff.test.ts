// docs/specs/035-pdf-documents/redaction-and-protection.md "Writing it": the person who set the open password hands it
// to the engine that opens the new file, once, and keeps it nowhere else.
import { describe, expect, it } from 'vitest';
import type { BlobKey } from '@livedoc/document';
import { PdfPasswordHandoff } from './pdf-password-handoff';

const KEY = 'b'.repeat(64) as BlobKey;

describe('PdfPasswordHandoff', () => {
  it('hands a password to the first that asks for its file, once', () => {
    PdfPasswordHandoff.give(KEY, 'secret');
    expect(PdfPasswordHandoff.take('c'.repeat(64) as BlobKey)).toBeNull();
    expect(PdfPasswordHandoff.take(KEY)).toBe('secret');
    expect(PdfPasswordHandoff.take(KEY)).toBeNull();
  });

  it('forgets a password whose file never became the stored file', () => {
    PdfPasswordHandoff.give(KEY, 'secret');
    PdfPasswordHandoff.drop(KEY);
    expect(PdfPasswordHandoff.take(KEY)).toBeNull();
  });
});
