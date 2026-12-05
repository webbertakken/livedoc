// A file read for the changes after a signature (docs/specs/035-pdf-documents/signing.md "The signatures panel"):
// each page's name, size and turn, its own marks and its fields, and how many signatures the file holds.
import type { PageInfo } from '../engine-contract';
import type { FileReading } from '../later-changes';
import type { PdfReader } from './reader';

/** The open file of `reader`, whose pages are `pages`, as the comparison reads it; no signature's bytes are read. */
export const fileReading = (reader: PdfReader, pages: readonly PageInfo[]): FileReading => ({
  pages: pages.map(({ name, width, height, rotation }, at) => ({
    name,
    width,
    height,
    rotation,
    marks: reader.fileMarks(at),
    fields: reader.fields(at),
  })),
  signatures: reader.signatures(undefined, 0).length,
});
