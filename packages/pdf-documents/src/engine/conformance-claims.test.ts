// saving.md "Conformance claims": an unchanged file keeps its claims; a file written otherwise than the stored one
// makes none, the rest of its metadata as it was, whichever way it is written and whatever it is made into.
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { madeWithout } from '../comments-taken';
import type { PdfEngine } from '../engine-contract';
import { HiddenInformation } from '../hidden-information';
import { PdfLiveChanges } from '../live-changes';
import { PdfChange, PdfChangeset } from '../pdf-change';
import { PageName } from '../page-name';
import { claimingPdf, readerWasm, textPdf } from '../testing/fixtures';
import { claimsOf } from './conformance-claims';
import { createPdfEngine } from './index';
import { xmpTextOf } from './metadata-stream';
import { roomBake } from './room-bake';
import { openWriter } from './writer';

const CLAIMS = ['PDF/A-2a', 'PDF/UA-1'];
const lines: string[] = [];
let engine: PdfEngine;

beforeAll(async () => {
  engine = await createPdfEngine({ wasm: readerWasm(), log: (line) => lines.push(line) });
});

beforeEach(async () => {
  await engine.open(claimingPdf());
  lines.length = 0;
});

const claimsIn = async (bytes: Uint8Array, password: string | null = null) =>
  claimsOf((await openWriter(bytes, password))!);

const removedSaid = () => lines.filter((line) => line.startsWith('[pdf] claim-removed'));

/** The live changes with one page turned, or its title set. */
function changed(kind: 'turn' | 'title'): Uint8Array {
  const doc = PdfLiveChanges.load();
  const change =
    kind === 'turn'
      ? [PdfChange.turnPage(PageName.ofObject(3), null, 90)!]
      : PdfChange.setProperties(false, {
          standard: { title: 'Rent' },
          custom: new Map(),
          drop: [],
        });
  expect(PdfChangeset.apply(doc, change).ok).toBe(true);
  return PdfLiveChanges.encode(doc);
}

describe('a file’s conformance claims', () => {
  it('are read as Properties names them, an older PDF/X from the information dictionary', async () => {
    expect(await engine.conformanceClaims()).toEqual(CLAIMS);
    expect(await claimsIn(claimingPdf({ pdfx: true }))).toEqual([...CLAIMS, 'PDF/X-1a:2001']);
    await engine.open(await textPdf(1));
    expect(await engine.conformanceClaims()).toEqual([]);
  });

  it('are kept by an unchanged file, byte for byte', async () => {
    const baked = await engine.bake(PdfLiveChanges.encode(PdfLiveChanges.load()));
    expect(baked).toMatchObject({ ok: true, kind: 'unchanged' });
    expect(baked.ok && baked.bytes).toEqual(claimingPdf());
    expect(removedSaid()).toEqual([]);
  });

  it('leave with an addition, the rest of the metadata as it was', async () => {
    const stored = claimingPdf();
    const baked = await engine.bake(changed('title'));
    if (!baked.ok) throw new Error(baked.refusal);
    expect(baked.kind).toBe('addition');
    expect(baked.bytes.slice(0, stored.length)).toEqual(stored);
    expect(await claimsIn(baked.bytes)).toEqual([]);
    const pdf = (await openWriter(baked.bytes, null))!;
    expect(xmpTextOf(pdf)).toContain('<dc:format>application/pdf</dc:format>');
    expect(xmpTextOf(pdf)).toContain('Rent');
    expect(removedSaid()).toEqual([
      '[pdf] claim-removed claim=pdfa',
      '[pdf] claim-removed claim=pdfua',
    ]);
  });

  it('are nowhere in a rewrite', async () => {
    const baked = await engine.bake(changed('turn'));
    if (!baked.ok) throw new Error(baked.refusal);
    expect(baked.kind).toBe('rewrite');
    expect(await claimsIn(baked.bytes)).toEqual([]);
    expect(new TextDecoder('latin1').decode(baked.bytes)).not.toContain('pdfaid:part');
  });

  it('take PDF/X out of the information dictionary too, its other entries kept', async () => {
    await engine.open(claimingPdf({ pdfx: true }));
    const baked = await engine.bake(changed('turn'));
    if (!baked.ok) throw new Error(baked.refusal);
    expect(await claimsIn(baked.bytes)).toEqual([]);
    await engine.open(baked.bytes);
    expect((await engine.documentProperties())?.standard.title).toBe('Lease');
    expect(removedSaid()).toContain('[pdf] claim-removed claim=pdfx');
  });

  it('leave with every file made from an unchanged one', async () => {
    const bytes = claimingPdf();
    const made: Record<string, Uint8Array | null | undefined> = {
      flattened: madeWithout(await engine.flatten(bytes, 'both'))?.bytes,
      withoutComments: madeWithout(await engine.withoutComments(bytes)),
      kept: await engine.keepPages(bytes, [0]),
      cut: await engine.cutPages(bytes, [0]),
      appended: await engine.appendPdf(bytes, await textPdf(1)),
      hidden: HiddenInformation.file(
        await engine.removeHidden(bytes, {
          kinds: new Set(['scripts']),
          marks: 'remove',
          keepTitle: true,
        }),
      )?.bytes,
    };
    for (const [name, file] of Object.entries(made)) {
      expect(file, name).toBeTruthy();
      expect(await claimsIn(file!), name).toEqual([]);
    }
  });
});

describe('a file to be signed', () => {
  const nothing = PdfLiveChanges.encode(PdfLiveChanges.load());

  it('has its claims taken out by an addition, though nobody changed it', async () => {
    const stored = claimingPdf();
    const baked = await engine.bake(nothing, new Map(), { unclaimed: true });
    if (!baked.ok) throw new Error(baked.refusal);
    expect(baked.kind).toBe('addition');
    expect(baked.bytes.slice(0, stored.length)).toEqual(stored);
    expect(await claimsIn(baked.bytes)).toEqual([]);
  });

  it('is the stored file itself where it claims nothing', async () => {
    const stored = await textPdf(1);
    await engine.open(stored);
    const baked = await engine.bake(nothing, new Map(), { unclaimed: true });
    expect(baked).toMatchObject({ ok: true, kind: 'unchanged' });
    expect(baked.ok && baked.bytes).toEqual(stored);
  });

  it('is baked by the room to the same bytes (signing.md "The signed file is checked by the room")', async () => {
    const here = await engine.bake(nothing, new Map(), { unclaimed: true });
    const room = await roomBake({
      stored: claimingPdf(),
      liveChanges: nothing,
      pictures: new Map(),
      faces: null,
      unclaimed: true,
    });
    expect(here.ok && room.ok && room.bytes).toEqual(here.ok && here.bytes);
  });
});
