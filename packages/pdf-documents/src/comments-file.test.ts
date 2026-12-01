// docs/specs/035-pdf-documents/comments.md "Importing and exporting": XFDF and FDF, each downloaded as its own type.
import { describe, expect, it } from 'vitest';
import { COMMENTS_FILE_FORMATS, COMMENTS_FILE_TYPES } from './comments-file';

describe('comments files', () => {
  it('declares each format as its own type', () => {
    expect(COMMENTS_FILE_FORMATS.map((format) => COMMENTS_FILE_TYPES[format])).toEqual([
      'application/vnd.adobe.xfdf',
      'application/vnd.fdf',
    ]);
  });
});
