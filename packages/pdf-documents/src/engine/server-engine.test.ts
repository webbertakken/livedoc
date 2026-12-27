// The engine as a server runs it (docs/specs/035-pdf-documents/performance.md "What a file asks for"): a file that asks
// too much never reaches the reader, by whichever call it comes.
import { describe, expect, it } from 'vitest';
import { pdfAsks } from '../file-asks/asks';
import { PDF_SERVER_ASKS } from '../limits';
import { protectedPdf, stream } from '../testing/fixtures';
import { bookPdf, drawingPdf, nestedFormsPdf } from '../testing/hostile';
import { nodeReader } from './node-reader';
import { heldTo } from './reader-memory';
import { PdfAsksTooMuch, serverEngine } from './server-engine';

const SMALL = { ...PDF_SERVER_ASKS, 'page-content': 5_000 };

describe('the engine on a server', () => {
  it('reads a file within the ceilings', async () => {
    const engine = await serverEngine(nodeReader, 'all', SMALL);
    const opened = await engine.open(nestedFormsPdf(3, 2));
    expect(opened.ok).toBe(true);
    expect((await engine.pageText(0))?.text).toContain('words');
    await engine.close();
  });

  it.each(['open', 'fileFacts', 'findHidden', 'withoutComments'] as const)(
    'refuses one past them, handed over by %s',
    async (call) => {
      const engine = await serverEngine(nodeReader, 'all', SMALL);
      const ask = engine[call] as (bytes: Uint8Array, more: null) => Promise<unknown>;
      await expect(ask(nestedFormsPdf(18, 4), null)).rejects.toThrow(PdfAsksTooMuch);
    },
  );

  it('reads some pages of a file whose content is past the ceiling, up to it', async () => {
    const small = { ...PDF_SERVER_ASKS, 'file-content': 10_000 };
    const all = await serverEngine(nodeReader, 'all', small);
    await expect(all.open(bookPdf(20))).rejects.toThrow(PdfAsksTooMuch);
    const some = await serverEngine(nodeReader, 'some', small);
    expect((await some.open(bookPdf(20))).ok).toBe(true);
    expect((await some.pageText(12))?.text).toContain('Page 13 line 50');
    const rest = async () => {
      for (let page = 0; page < 20; page += 1) await some.pageText(page);
    };
    await expect(rest()).rejects.toThrow(PdfAsksTooMuch);
    await some.close();
  });

  it('draws the pages within the ceiling of a file with one past it, whose text it reads', async () => {
    const heavy = drawingPdf('/Pattern << /P 5 0 R >>', '/Pattern cs /P scn 0 0 600 800 re f', [
      '<< /Type /Pattern /PatternType 1 /BBox [0 0 1 1] /XStep .000001 /YStep .000001 /Length 13 >>\nstream\n0 0 1 1 re f \nendstream',
    ]);
    const engine = await serverEngine(nodeReader);
    expect((await engine.open(heavy)).ok).toBe(true);
    expect((await engine.pageText(0))?.text).toBe('');
    await expect(engine.drawPage(0, 0.1, 0)).rejects.toThrow(PdfAsksTooMuch);
    await engine.open(nestedFormsPdf(2, 1));
    expect(await engine.drawPage(0, 0.1, 0)).not.toBeNull();
    await engine.close();
  });

  it('counts an encrypted file that opens without a password as the reader has it', async () => {
    const locked = await protectedPdf(
      { userPassword: '', ownerPassword: 'o' },
      nestedFormsPdf(18, 3),
    );
    const engine = await serverEngine(nodeReader, 'all', SMALL);
    await expect(engine.open(locked)).rejects.toThrow(PdfAsksTooMuch);
    const honest = await protectedPdf(
      { userPassword: '', ownerPassword: 'o' },
      nestedFormsPdf(2, 2),
    );
    expect((await engine.open(honest)).ok).toBe(true);
    expect(await engine.drawPage(0, 0.1, 0)).not.toBeNull();
    await engine.close();
  });
});

describe('a file that may be read in two ways', () => {
  /** A page whose list of names, object 5, is written twice: the cross-reference names the first, which draws `form`. */
  const listedTwice = (form: string) => {
    const names = ['<< /X 6 0 R >>', stream('/Type /XObject /Subtype /Form /BBox [0 0 9 9]', form)];
    const text = Buffer.from(drawingPdf('/XObject 5 0 R', '/X Do', names)).toString('latin1');
    const xref = text.lastIndexOf('xref\n0 ');
    const more = '5 0 obj\n<< >>\nendobj\n';
    const moved = text.slice(xref).replace(/startxref\n\d+/, `startxref\n${xref + more.length}`);
    return new Uint8Array(Buffer.from(text.slice(0, xref) + more + moved, 'latin1'));
  };

  it('is counted as the reader has it, whichever writing comes last', async () => {
    const file = listedTwice('0 0 9 9 re f\n'.repeat(1_000));
    expect(pdfAsks(file, SMALL)).toMatchObject({ ok: true, asks: { rewritten: true } });
    const engine = await serverEngine(nodeReader, 'all', SMALL);
    await expect(engine.open(file)).rejects.toThrow(PdfAsksTooMuch);
    expect((await engine.open(listedTwice('0 0 9 9 re f'))).ok).toBe(true);
    await engine.close();
  });

  it.each([
    ['a number with a fraction as an object’s', /6 0 obj/, '6.5 0 obj'],
    ['a sign before an object’s number', /6 0 obj/, '+6 0 obj'],
    ['a number with a fraction as a reference’s', /\/X 6 0 R/, '/X 6.9 0 R'],
    ['words behind the start of a stream', /stream\n\/X Do/, 'stream junk\n/X Do'],
  ])('is counted with %s', (_, written, instead) => {
    const text = Buffer.from(nestedFormsPdf(18, 4)).toString('latin1');
    const file = new Uint8Array(Buffer.from(text.replace(written, instead), 'latin1'));
    expect(pdfAsks(file, SMALL)).toMatchObject({ ok: false, what: 'page-content' });
  });
});

describe('the memory of the reader', () => {
  it('grows to its ceiling and no further', () => {
    const asked: number[] = [];
    const grow = (bytes: number) => asked.push(bytes) > 0;
    const { env } = heldTo({ env: { emscripten_resize_heap: grow, other: () => 1 } }, 1_000);
    const held = env as { emscripten_resize_heap: typeof grow };
    expect([held.emscripten_resize_heap(800), held.emscripten_resize_heap(900)]).toEqual([
      true,
      false,
    ]);
    expect(asked).toEqual([800]);
  });
});
