// document-tools.md "Security", "Fonts": every action a file holds that LiveDoc never performs, counted by kind, each
// once however its next ones loop, with its scripts; its encryption; and every font its pages use, each once, named,
// typed and placed as embedded or not, its encoding read.
import { describe, expect, it } from 'vitest';
import { PDF } from '@libpdf/core';
import { protectedPdf, readerWasm, textPdf, type3Pdf, wantingPdf } from '../testing/fixtures';
import { createPdfEngine } from './index';
import { readFonts, readSecurity } from './properties-tabs-file';
import { openWriter } from './writer';

describe('what a file wanted', () => {
  it('counts each action LiveDoc never performs by kind, each once, with the scripts', async () => {
    const pdf = (await openWriter(wantingPdf(), null))!;
    const read = readSecurity(pdf, false);
    expect(Object.fromEntries(read.wanted)).toEqual({
      script: 3,
      command: 1,
      launch: 1,
      submit: 1,
      hide: 1,
      layers: 1,
      media: 1,
    });
    expect(read.scripts).toBe(3);
    expect(read.cut).toBe(false);
    expect(read.encryption).toBeNull();
  });

  it('reads at least the most, and says so', async () => {
    const pdf = (await openWriter(wantingPdf(), null))!;
    expect(readSecurity(pdf, false, 2).cut).toBe(true);
  });

  it('reads a file’s encryption and its passwords', async () => {
    const bytes = await protectedPdf({
      ownerPassword: 'owner',
      algorithm: 'AES-256',
      permissions: { print: false },
    });
    const pdf = (await openWriter(bytes, null))!;
    expect(readSecurity(pdf, false).encryption).toEqual({
      algorithm: 'AES-256',
      bits: 256,
      openPassword: false,
      permissionsPassword: true,
    });
  });
});

describe('the fonts a file uses', () => {
  it('lists a standard font as not embedded, with its encoding', async () => {
    const pdf = await PDF.load(await textPdf(2));
    expect(readFonts(pdf).fonts).toEqual([
      { name: 'Helvetica', kind: 'type1', embedding: 'not-embedded', encoding: 'WinAnsiEncoding' },
    ]);
  });

  it('lists a Type 3 font as embedded, with its own encoding', async () => {
    const pdf = await PDF.load(type3Pdf());
    const fonts = readFonts(pdf).fonts;
    expect(fonts.find((font) => font.kind === 'type3')).toMatchObject({
      embedding: 'embedded',
      encoding: 'Custom',
    });
  });
});

describe('the engine’s Security and Fonts', () => {
  it('says a file asks a password to open where it was opened with one', async () => {
    const engine = await createPdfEngine({ wasm: readerWasm() });
    const bytes = await protectedPdf({ userPassword: 'open', ownerPassword: 'owner' });
    const asked = await engine.open(bytes);
    expect(asked).toMatchObject({ ok: false, needsPassword: true });
    expect((await engine.unlock('open')).ok).toBe(true);
    expect((await engine.documentSecurity())?.encryption).toMatchObject({
      openPassword: true,
      permissionsPassword: true,
    });
    expect((await engine.documentFonts())?.fonts.map(({ name }) => name)).toEqual(['Helvetica']);
  });
});
