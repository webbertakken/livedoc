// A page's content streams, which every reader reads as one, a white byte between each (ISO 32000-2, 7.8.2).
import { PdfArray, PdfRef, PdfStream, type PDF, type PdfDict, type PdfObject } from '@libpdf/core';

const NEW_LINE = 0x0a;

/** What a value is, its reference followed. */
export const resolved = (pdf: PDF, value: PdfObject | undefined): PdfObject | undefined =>
  value instanceof PdfRef ? (pdf.getObject(value) ?? undefined) : value;

/** The content streams a page draws from, in order. */
export function contentStreamsOf(pdf: PDF, page: PdfDict): PdfStream[] {
  const contents = resolved(pdf, page.get('Contents'));
  const list = contents instanceof PdfArray ? contents.toArray() : [contents];
  return list.flatMap((each) => {
    const stream = resolved(pdf, each ?? undefined);
    return stream instanceof PdfStream ? [stream] : [];
  });
}

/** The streams as one; null where one cannot be read, which draws nothing in any reader. */
export function joinedContent(streams: readonly PdfStream[]): Uint8Array | null {
  try {
    const parts = streams.map((stream) => stream.getDecodedData());
    const whole = new Uint8Array(parts.reduce((sum, part) => sum + part.length + 1, 0));
    let at = 0;
    for (const part of parts) {
      whole.set(part, at);
      whole[at + part.length] = NEW_LINE;
      at += part.length + 1;
    }
    return whole;
  } catch {
    return null;
  }
}
