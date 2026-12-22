// docs/specs/035-pdf-documents/security.md "Abuse cases" (a parser crash or hang; hostile geometry or text): a
// fuzzed corpus through the engine. Each file of the corpus and the fixtures is broken in seeded ways (bytes flipped,
// cut short, a run copied over another); every mutant is opened and read through the engine's every reading call,
// which answers with a value, an empty answer or a named refusal, never a throw; whatever it gives back stays within
// the engine's bounds; and once the run is over a clean file still opens. Seeded, so a failure is the same mutant again.
import { beforeAll, describe, expect, it } from 'vitest';
import type { PdfEngine } from '../engine-contract';
import { PDF_MAX_COORDINATE } from '../limits';
import { corpusBytes, corpusFiles } from '../testing/corpus';
import { linksPdf, marksPdf, outlinePdf, readerWasm, textPdf } from '../testing/fixtures';
import { createPdfEngine } from './index';

// How many mutants each seed file gives, and the seed they come from: enough to reach the cross-reference table, the
// streams and the trailer of every seed in a few seconds.
const MUTANTS_A_FILE = 6;
const SEED = 0x5eed_0022;
// The largest seed file fuzzed: a bigger one spends the run on its pictures' bytes.
const SEED_MAX_BYTES = 256 * 1024;

/** A small, seeded generator (mulberry32): the same mutants every run. */
function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Mutation = 'flip' | 'cut' | 'splice';
const MUTATIONS: readonly Mutation[] = ['flip', 'cut', 'splice'];

/** One mutant of `bytes`: a few bytes flipped, the file cut short, or a run of it copied over another place. */
function mutate(bytes: Uint8Array, kind: Mutation, next: () => number): Uint8Array<ArrayBuffer> {
  const at = (span: number) => Math.floor(next() * span);
  if (kind === 'cut') return new Uint8Array(bytes.slice(0, Math.max(1, at(bytes.length))));
  const out = new Uint8Array(bytes);
  if (kind === 'flip') {
    for (let n = 0; n < 1 + at(16); n += 1) {
      const place = at(out.length);
      out[place] = out[place]! ^ (1 << at(8));
    }
    return out;
  }
  const length = 1 + at(Math.min(512, out.length));
  const from = at(out.length - length);
  out.copyWithin(at(out.length - length), from, from + length);
  return out;
}

const within = (n: number) => Number.isFinite(n) && Math.abs(n) <= PDF_MAX_COORDINATE;

/** Reads a mutant through every reading call; answers what broke the bounds, empty where nothing did. */
async function readAll(engine: PdfEngine, bytes: Uint8Array<ArrayBuffer>): Promise<string[]> {
  const broken: string[] = [];
  const opened = await engine.open(bytes);
  if (!opened.ok) return broken;
  await engine.outline();
  for (let index = 0; index < Math.min(opened.pages.length, 2); index += 1) {
    const page = opened.pages[index]!;
    if (!within(page.width) || !within(page.height)) broken.push(`page ${index} size`);
    const text = await engine.pageText(index);
    if (text && text.boxes.some((n) => !Number.isFinite(n)))
      broken.push(`page ${index} text boxes`);
    for (const link of await engine.links(index))
      if (!link.rect.every(within)) broken.push(`page ${index} link rect`);
    for (const mark of await engine.fileMarks(index))
      if (!mark.rect.every(within)) broken.push(`page ${index} mark rect`);
    for (const field of await engine.fields(index))
      if (!field.rect.every(within)) broken.push(`page ${index} field rect`);
    const drawn = await engine.drawPage(index, 0.1);
    if (drawn && drawn.rgba.length !== drawn.width * drawn.height * 4)
      broken.push(`page ${index} picture`);
  }
  return broken;
}

describe('a fuzzed corpus through the engine', () => {
  let engine: PdfEngine;
  const seeds: { name: string; bytes: Uint8Array }[] = [];

  beforeAll(async () => {
    engine = await createPdfEngine({ wasm: readerWasm(), log: () => {} });
    seeds.push(
      { name: 'text', bytes: await textPdf(2) },
      { name: 'links', bytes: linksPdf() },
      { name: 'marks', bytes: marksPdf() },
      { name: 'outline', bytes: outlinePdf() },
    );
    for (const file of corpusFiles()) {
      const bytes = corpusBytes(file);
      if (bytes.length <= SEED_MAX_BYTES) seeds.push({ name: file.file, bytes });
    }
  });

  it('answers every mutant with a value or a refusal, within its bounds, and still opens a clean file', async () => {
    const next = random(SEED);
    const broken: string[] = [];
    let read = 0;
    for (const seed of seeds) {
      for (let n = 0; n < MUTANTS_A_FILE; n += 1) {
        const kind = MUTATIONS[n % MUTATIONS.length]!;
        const found = await readAll(engine, mutate(seed.bytes, kind, next));
        broken.push(...found.map((what) => `${seed.name} ${kind} #${n}: ${what}`));
        read += 1;
      }
    }
    expect(read).toBeGreaterThanOrEqual(seeds.length * MUTANTS_A_FILE);
    expect(broken).toEqual([]);
    const clean = await engine.open(await textPdf(1));
    expect(clean.ok).toBe(true);
  }, 120_000);
});
