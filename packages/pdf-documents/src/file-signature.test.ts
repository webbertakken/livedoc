import { describe, expect, it } from 'vitest';
import {
  DOCUMENT_TIME_STAMP,
  fileCertification,
  FileSignature,
  type FileSignatureRead,
} from './file-signature';
import { PDF_NAME_MAX_CHARS, PDF_PROPERTY_MAX_CHARS } from './limits';

const read: FileSignatureRead = {
  said: {
    encoding: 'ETSI.CAdES.detached',
    time: 'D:20261121140203Z',
    reason: 'I approve',
    permission: 0,
  },
  signedBytes: 1000,
  fileBytes: 1000,
  signer: null,
  check: 'intact',
};
const saying = (over: Partial<FileSignatureRead['said']>, signedBytes: number | null = 1000) =>
  FileSignature.of({ ...read, signedBytes, said: { ...read.said, ...over } });

// signing.md "The signatures panel"
describe('a signature read from a file', () => {
  it('says what the file says of it', () => {
    expect(FileSignature.of(read)).toEqual({
      encoding: 'ETSI.CAdES.detached',
      time: 'D:20261121140203Z',
      reason: 'I approve',
      covers: 'whole-file',
      signedBytes: 1000,
      certifies: null,
      signer: null,
      check: 'intact',
      timeStamp: null,
      verificationInformation: false,
      field: null,
    });
  });

  it('covers the whole file, the file before later changes, or nothing that can be said', () => {
    expect(saying({}, 1000).covers).toBe('whole-file');
    expect(saying({}, 800)).toMatchObject({ covers: 'earlier-state', signedBytes: 800 });
    expect(saying({}, null)).toMatchObject({ covers: 'unknown', signedBytes: null });
  });

  // signing.md "Certified files"
  it('says what a certifying signature allows afterwards', () => {
    const certifies = (permission: number) => saying({ permission }).certifies;
    expect(certifies(1)).toBe('no-changes');
    expect(certifies(2)).toBe('fields');
    expect(certifies(3)).toBe('fields-and-marks');
    expect(certifies(0)).toBeNull();
    expect(certifies(4)).toBeNull();
  });

  it('cuts the file’s own words to what a file’s strings may be', () => {
    const long = saying({
      encoding: 'e'.repeat(999),
      time: 't'.repeat(999),
      reason: 'r'.repeat(9999),
    });
    expect(long.encoding).toHaveLength(PDF_NAME_MAX_CHARS);
    expect(long.time).toHaveLength(PDF_NAME_MAX_CHARS);
    expect(long.reason).toHaveLength(PDF_PROPERTY_MAX_CHARS);
  });
});

// signing.md "Certified files": the file's certification is its first certificate signature's, where that one
// certifies.
describe('the file’s certification', () => {
  const signature = (
    signedBytes: number | null,
    permission: number,
    encoding = 'ETSI.CAdES.detached',
  ) => saying({ permission, encoding }, signedBytes);

  it('is the first signature’s, the one that signed the fewest bytes', () => {
    const later = signature(1000, 0);
    const first = signature(700, 2);
    expect(fileCertification([later, first])).toBe('fields');
  });

  it('is none where a later signature says it certifies', () => {
    expect(fileCertification([signature(700, 0), signature(1000, 1)])).toBeNull();
  });

  it('passes over a document time stamp, and comes after one whose bytes can’t be said', () => {
    const stamp = signature(500, 0, DOCUMENT_TIME_STAMP);
    expect(fileCertification([stamp, signature(700, 3)])).toBe('fields-and-marks');
    expect(fileCertification([signature(null, 1), signature(700, 0)])).toBeNull();
    expect(fileCertification([])).toBeNull();
  });
});
