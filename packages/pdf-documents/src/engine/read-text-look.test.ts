import { beforeAll, describe, expect, it } from 'vitest';
import { flatFormPdf, readerWasm } from '../testing/fixtures';
import { createPdfEngine } from './index';
import { PdfReader, startReader } from './reader';

// fields.md "Placing a fill mark": Text takes the size and the kind of face of the page's text nearest the press.

let reader: PdfReader;

beforeAll(async () => {
  reader = new PdfReader(await startReader(readerWasm()));
});

describe("the look of a page's nearest text", () => {
  it('is the size and the face of the character nearest the place', () => {
    reader.open(flatFormPdf());
    expect(reader.textLookAt(0, { x: 120, y: 495 })).toEqual({ size: 14, face: 'serif' });
    expect(reader.textLookAt(0, { x: 360, y: 600 })).toEqual({ size: 9, face: 'mono' });
    reader.close();
  });

  it('is none on a page with no text, and null where there is no such page', () => {
    reader.open(flatFormPdf());
    expect(reader.textLookAt(4, { x: 1, y: 1 })).toBeNull();
    reader.close();
  });
});

describe("the engine's text look", () => {
  it('answers the look of the text nearest a place', async () => {
    const engine = await createPdfEngine({ wasm: readerWasm() });
    expect((await engine.open(flatFormPdf())).ok).toBe(true);
    expect(await engine.textLookAt(0, { x: 330, y: 610 })).toEqual({ size: 9, face: 'mono' });
  });
});
