// docs/specs/035-pdf-documents/performance.md "The first pages": the file is opened and its first page drawn with none
// of the rest of the engine's code; anything more is the whole engine's, which takes over the reader with the file
// open in it, and answers as an engine that had opened the file itself.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { PdfEngine } from '../engine-contract';
import {
  layersPdf,
  outlinePdf,
  protectedPdf,
  readerWasm,
  lockedPdf,
  textPdf,
} from '../testing/fixtures';
import { scriptsPdf } from '../testing/hostile';
import { pdfEngineOver } from './engine';
import { PdfReader, startReader, type Pdfium } from './reader';
import { readingEngine, type LoadWholeEngine } from './reading-engine';

let pdfium: Pdfium;
beforeAll(async () => {
  pdfium = await startReader(readerWasm());
});

/** An engine reading first, whose rest loads when it is let: at once unless `held`. */
function reading(load?: LoadWholeEngine) {
  const lines: string[] = [];
  const log = (line: string) => lines.push(line.replace(/ms=\d+/, 'ms=0'));
  const whole = vi.fn<LoadWholeEngine>(
    load ??
      (async () => (held) => pdfEngineOver(pdfium, undefined, log, undefined, undefined, held)),
  );
  return { engine: readingEngine(pdfium, whole, log), whole, lines };
}

const sameAs = async (bytes: Uint8Array<ArrayBuffer>, ask: (engine: PdfEngine) => unknown) => {
  const alone = pdfEngineOver(pdfium);
  await alone.open(bytes.slice());
  const answer = await ask(alone);
  await alone.close();
  return answer;
};

describe('the engine as a page is first read', () => {
  it('opens a file and draws its page with nothing else loaded, as the whole engine does', async () => {
    const bytes = await textPdf(2);
    const { engine, whole } = reading();

    const opened = await engine.open(bytes.slice());
    expect(whole).not.toHaveBeenCalled();
    const drawn = await engine.drawPage(0, 1, 0, undefined, 'dark');

    expect(opened.ok && opened.pages.length).toBe(2);
    expect(drawn).toEqual(
      await sameAs(bytes, (alone) => alone.drawPage(0, 1, 0, undefined, 'dark')),
    );
    expect(await engine.heldBytes()).toBeGreaterThan(0);
    await engine.givePixels(drawn!.rgba);
    await engine.close();
  });

  it('asks for the rest with the first call that needs it, once', async () => {
    const { engine, whole, lines } = reading();
    await engine.open(await textPdf(2));
    await engine.drawPage(0, 1);
    await engine.drawPage(1, 1);
    expect(whole).not.toHaveBeenCalled();
    await engine.outline();
    await engine.pageText(0);

    expect(whole).toHaveBeenCalledOnce();
    expect(lines).toEqual(
      expect.arrayContaining(['[pdf] whole-engine-asked', '[pdf] whole-engine-loaded ms=0']),
    );
    await engine.close();
  });

  it('answers what only the whole engine can on the file it has open, parsing it no second time', async () => {
    const bytes = outlinePdf();
    const parses = vi.spyOn(PdfReader.prototype, 'open');
    const { engine } = reading();
    await engine.open(bytes.slice());
    const outline = await engine.outline();
    const drawn = await engine.drawPage(0, 1);
    expect(parses).toHaveBeenCalledOnce();
    parses.mockRestore();

    expect(outline.items.length).toBeGreaterThan(0);
    expect(outline).toEqual(await sameAs(bytes, (alone) => alone.outline()));
    expect(drawn).toEqual(await sameAs(bytes, (alone) => alone.drawPage(0, 1)));
    // The writer reads the same bytes: an unchanged file is answered as it came.
    const baked = await engine.bake(new Uint8Array([0, 0]));
    expect(baked.ok && baked.bytes).toEqual(bytes);
    await engine.close();
  });

  it('draws a page without a layer through the whole engine, which writes that copy', async () => {
    const { engine, whole } = reading();
    await engine.open(layersPdf());
    const [layer] = await engine.layers();
    await engine.close();
    const again = reading();
    await again.engine.open(layersPdf());

    expect(await again.engine.drawPage(0, 1, 0, [layer!.id])).not.toBeNull();
    expect(again.whole).toHaveBeenCalledOnce();
    expect(whole).toHaveBeenCalledOnce();
    await again.engine.close();
  });

  it('keeps a protected file for its password, given to the whole engine', async () => {
    const { engine } = reading();
    const opened = await engine.open(await protectedPdf({ userPassword: 'open sesame' }));
    expect(opened.ok ? null : opened.needsPassword).toBe(true);

    expect((await engine.unlock('swordfish')).ok).toBe(false);
    expect((await engine.unlock('open sesame')).ok).toBe(true);
    expect(await engine.protection()).toMatchObject({ protected: true });
    await engine.close();
  });

  it('refuses what it cannot read by name, and counts a file’s scripts without running one', async () => {
    const { engine, lines } = reading();
    expect(await engine.open(lockedPdf('/Adobe.PubSec'))).toMatchObject({ ok: false });
    await engine.open(scriptsPdf());

    expect(lines).toContain('[pdf] script-ignored count=2');
    await engine.close();
  });

  it('answers with no file open as the whole engine does', async () => {
    const { engine } = reading();

    expect(await engine.outline()).toEqual({ items: [], cut: false });
    await engine.close();
  });

  it('asks again for the rest where it could not load, and keeps drawing meanwhile', async () => {
    const whole = vi.fn<LoadWholeEngine>().mockRejectedValueOnce(new Error('offline'));
    const { engine, lines } = reading(whole);
    await engine.open(await textPdf(1));
    await expect(engine.outline()).rejects.toThrow('offline');
    expect(lines).toContain('[pdf] whole-engine-failed');
    expect(await engine.drawPage(0, 1)).not.toBeNull();
    whole.mockResolvedValue((held) =>
      pdfEngineOver(pdfium, undefined, undefined, undefined, undefined, held),
    );

    expect(await engine.outline()).toEqual({ items: [], cut: false });
    expect(whole).toHaveBeenCalledTimes(2);
    await engine.close();
  });

  it('is handed out of an async function as itself', async () => {
    const { engine } = reading();

    expect(await (async () => engine)()).toBe(engine);
  });
});
