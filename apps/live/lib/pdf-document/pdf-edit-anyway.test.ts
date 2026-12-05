// signing.md "Changes after a signature" (fork F8): asked once per stored file per person, in this browser; a browser
// that keeps nothing asks each time; nothing is asked until the signatures are read, nor on a file with none.
import { describe, expect, it } from 'vitest';
import { PdfCertifiedChanges, PdfLiveChanges } from '@livedoc/pdf-documents';
import { PdfEditAnyway } from './pdf-edit-anyway';

const memory = () => {
  const held = new Map<string, string>();
  return {
    getItem: (key: string) => held.get(key) ?? null,
    setItem: (key: string, value: string) => void held.set(key, value),
  };
};
const refusing = {
  getItem: () => {
    throw new Error('denied');
  },
  setItem: () => {
    throw new Error('full');
  },
};

describe('PdfEditAnyway', () => {
  it('asks on a signed file until Edit anyway is kept for its stored file', () => {
    const doc = PdfLiveChanges.load();
    const storage = memory();
    expect(PdfEditAnyway.asks(doc, 'sha256-a', storage)).toBeNull();
    PdfCertifiedChanges.hold(doc, null, 2);
    expect(PdfEditAnyway.asks(doc, 'sha256-a', storage)).toContain('invalidate 2 signatures');
    PdfEditAnyway.keep('sha256-a', storage);
    expect(PdfEditAnyway.asks(doc, 'sha256-a', storage)).toBeNull();
    expect(PdfEditAnyway.asks(doc, 'sha256-b', storage)).not.toBeNull();
  });

  it('asks each time where the browser keeps nothing', () => {
    const doc = PdfLiveChanges.load();
    PdfCertifiedChanges.hold(doc, null, 1);
    PdfEditAnyway.keep('sha256-a', refusing);
    expect(PdfEditAnyway.kept('sha256-a', refusing)).toBe(false);
    expect(PdfEditAnyway.asks(doc, 'sha256-a', refusing)).not.toBeNull();
    expect(PdfEditAnyway.kept('sha256-a', null)).toBe(false);
  });
});
