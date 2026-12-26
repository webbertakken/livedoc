// signing.md "Certificate signatures": Visible or not, In the file (a box a new field with its widget on the page, an
// empty field keeping its own widget, both in the signing's own addition, a signature not visible always a field of
// its own), The visible appearance (real text, Helvetica or the mark faces), Lock after signing; each signed file
// intact, read back, and judged a signature and nothing else ("The signed file is checked by the room").
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  formPdf,
  markFaceFiles,
  pngOf,
  rawPdf,
  readerWasm,
  signaturesPdf,
  textPdf,
  TINY_JPEG,
} from '../testing/fixtures';
import {
  readCertificateFile,
  signWithCertificate,
  type SigningDetails,
} from './certificate-signing';
import { checkSignatures } from './check-signature';
import { createPdfEngine } from './index';
import type { Box } from '../mark';
import { PdfReader, startReader } from './reader';
import { judgeSignatureTail } from './signature-tail';

type Signer = Extract<Awaited<ReturnType<typeof readCertificateFile>>, { ok: true }>['signer'];

const NOW = new Date(Date.UTC(2026, 11, 4, 17, 20));
const LINES = ['Signed by Ada Lovelace', '4 December 2026, 17:20 GMT', 'Reason: I approve'];
let signer: Signer;

beforeAll(async () => {
  const file = new Uint8Array(
    readFileSync(new URL('../testing/certificates/signer.p12', import.meta.url)),
  );
  const read = await readCertificateFile(file, 'livedoc', NOW);
  if (!read.ok) throw new Error(read.reason);
  signer = read.signer;
});

async function sign(stored: Uint8Array<ArrayBuffer>, details: Omit<SigningDetails, 'now'>) {
  const made = await signWithCertificate(stored, signer, { ...details, now: NOW });
  if (!made.ok) throw new Error(made.reason);
  return made.bytes;
}

/** What the signing appended, as text. */
const tailText = (stored: Uint8Array, signed: Uint8Array) =>
  new TextDecoder('latin1').decode(signed.subarray(stored.length));

/**
 * The signed file checked: intact by LiveDoc, by poppler and qpdf where installed, and judged by the room. Poppler 24
 * reads a signature's value only on a field that is its own widget (seen: a field with its widget apart, signed as the
 * standard has it, reads as not signed there, flattened by qpdf too), so for such a field it is not asked.
 */
async function checked(
  stored: Uint8Array<ArrayBuffer>,
  signed: Uint8Array<ArrayBuffer>,
  { poppler = true } = {},
) {
  expect(signed.subarray(0, stored.length)).toEqual(stored);
  const reader = new PdfReader(await startReader(readerWasm()));
  reader.open(signed);
  const signatures = reader.signatures();
  const checks = await checkSignatures(signatures, signed, signatures.length);
  reader.close();
  expect(checks.at(-1)).toBe('intact');
  const file = join(mkdtempSync(join(tmpdir(), 'pdf-visible-signing-')), 'signed.pdf');
  writeFileSync(file, signed);
  const run = (tool: string, args: string[]) => {
    try {
      return execFileSync(tool, [...args, file], { encoding: 'utf8' });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  };
  const pdfsig = run('pdfsig', ['-nocert']);
  if (poppler && pdfsig !== null)
    expect(pdfsig).toContain('Signature Validation: Signature is Valid.');
  const qpdf = run('qpdf', ['--check']);
  if (qpdf !== null) expect(qpdf).toContain('No syntax or stream encoding errors found');
  expect(await judgeSignatureTail(stored, signed.subarray(stored.length))).toEqual({ ok: true });
}

async function fieldsOf(bytes: Uint8Array, page: number) {
  const reader = new PdfReader(await startReader(readerWasm()));
  reader.open(bytes);
  const fields = reader.fields(page);
  reader.close();
  return fields;
}

describe('signing visibly in a box drawn on a page', () => {
  it('adds a field of its own on that page, its appearance the lines as real text in a frame', async () => {
    const stored = await textPdf(2);
    const rect = [72, 600, 252, 654] as const;
    const signed = await sign(stored, {
      reason: 'I approve',
      visible: { place: { kind: 'box', page: 1, rect }, lines: LINES },
    });
    await checked(stored, signed);
    const added = tailText(stored, signed);
    expect(added).toContain('(Signed by Ada Lovelace) Tj');
    expect(added).toContain('(Reason: I approve) Tj');
    expect(added).toContain('/BaseFont /Helvetica');
    expect(added).toContain('/T (Signature_1)');
    expect(added).not.toContain('/Lock');
    const [field] = await fieldsOf(signed, 1);
    expect(field).toMatchObject({
      name: 'Signature_1',
      type: 'signature',
      signed: true,
      hidden: false,
    });
    expect(field!.rect.map(Math.round)).toEqual([...rect]);
    expect(await fieldsOf(signed, 0)).toEqual([]);
  });

  // saving.md "What is kept untouched": most software writes a page's list of annotations as an object of its own.
  it('keeps what the page has where its list of annotations is an object of its own', async () => {
    const stored = rawPdf([
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Annots 4 0 R >>',
      '[5 0 R]',
      '<< /Type /Annot /Subtype /Square /Rect [72 400 172 420] /NM (kept) /C [1 0 0] >>',
    ]);
    const rect = [72, 600, 252, 654] as const;
    const signed = await sign(stored, {
      visible: { place: { kind: 'box', page: 0, rect }, lines: LINES },
    });
    await checked(stored, signed);
    const reader = new PdfReader(await startReader(readerWasm()));
    reader.open(signed);
    const kept = reader.fileMarks(0).map(({ id }) => id);
    reader.close();
    expect(kept).toEqual(['kept']);
    expect(await fieldsOf(signed, 0)).toHaveLength(1);
  });

  it('sets words Helvetica lacks in the mark faces, and refuses where it has none to read', async () => {
    const stored = await textPdf(1);
    const lines = ['Signed by Łukasz 王小明'];
    const visible = { place: { kind: 'box', page: 0, rect: [72, 72, 252, 126] }, lines } as const;
    const signed = await sign(stored, { visible, faces: markFaceFiles });
    await checked(stored, signed);
    expect(tailText(stored, signed)).toContain('/Subtype /Type0');
    expect(await signWithCertificate(stored, signer, { now: NOW, visible })).toEqual({
      ok: false,
      reason: 'failed',
    });
  });

  // "The visible appearance": Its graphic, an image in the appearance, a PNG's see-through its soft mask.
  it('draws a PNG graphic left of the lines, its see-through a soft mask', async () => {
    const stored = await textPdf(1);
    const graphic = { type: 'png', bytes: pngOf(40, 20, [0, 0, 128, 200]) } as const;
    const signed = await sign(stored, {
      visible: {
        place: { kind: 'box', page: 0, rect: [72, 600, 252, 654] },
        lines: LINES,
        graphic,
      },
    });
    await checked(stored, signed);
    const added = tailText(stored, signed);
    expect(added).toContain('/Subtype /Image');
    expect(added).toContain('/SMask');
    expect(added).toMatch(/\/Im0 Do/);
    expect(added).toContain('(Signed by Ada Lovelace) Tj');
  });

  it('draws a JPEG graphic as its own bytes, and refuses bytes that are not the picture they say', async () => {
    const stored = await textPdf(1);
    const place = { kind: 'box', page: 0, rect: [72, 600, 252, 654] } as const;
    const signed = await sign(stored, {
      visible: { place, lines: LINES, graphic: { type: 'jpeg', bytes: TINY_JPEG } },
    });
    await checked(stored, signed);
    expect(tailText(stored, signed)).toContain('/Filter /DCTDecode');
    expect(
      await signWithCertificate(stored, signer, {
        now: NOW,
        visible: { place, lines: LINES, graphic: { type: 'png', bytes: TINY_JPEG } },
      }),
    ).toEqual({ ok: false, reason: 'failed' });
  });

  it('numbers its field after the fields the form has, and refuses a page the file lacks', async () => {
    const stored = await textPdf(1);
    const first = await sign(stored, {
      visible: { place: { kind: 'box', page: 0, rect: [72, 72, 252, 126] }, lines: LINES },
    });
    const second = await sign(first, {
      visible: { place: { kind: 'box', page: 0, rect: [300, 72, 480, 126] }, lines: LINES },
    });
    await checked(first, second);
    expect(tailText(first, second)).toContain('/T (Signature_2)');
    expect(
      await signWithCertificate(stored, signer, {
        now: NOW,
        visible: { place: { kind: 'box', page: 3, rect: [72, 72, 252, 126] }, lines: LINES },
      }),
    ).toEqual({ ok: false, reason: 'failed' });
  });
});

describe('signing visibly in an empty signature field', () => {
  it('gives the field its value and appearance, its widget where it was', async () => {
    const stored = formPdf();
    const before = (await fieldsOf(stored, 0)).find((field) => field.type === 'signature')!;
    expect(before.signed).toBe(false);
    const signed = await sign(stored, {
      visible: { place: { kind: 'field', name: before.name }, lines: LINES },
    });
    await checked(stored, signed);
    const after = (await fieldsOf(signed, 0)).find((field) => field.name === before.name)!;
    expect(after).toMatchObject({ signed: true, rect: before.rect, hidden: false });
    expect(tailText(stored, signed)).toContain('(Signed by Ada Lovelace) Tj');
    expect(tailText(stored, signed)).not.toContain('/T (Signature_1)');
  });

  it('gives each widget of a field with widgets apart its appearance, the field its value', async () => {
    const stored = rawPdf([
      '<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [4 0 R] >> >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << >> /Annots [5 0 R] >>',
      '<< /FT /Sig /T (Approval) /Kids [5 0 R] >>',
      '<< /Type /Annot /Subtype /Widget /Parent 4 0 R /P 3 0 R /Rect [72 72 272 122] >>',
    ]);
    const signed = await sign(stored, {
      visible: { place: { kind: 'field', name: 'Approval' }, lines: LINES },
      lock: true,
    });
    await checked(stored, signed, { poppler: false });
    expect(tailText(stored, signed)).toContain('/Action /All');
    // Its widget apart, the field's value is not seen by the reader; signing it again is refused all the same.
    const [field] = await fieldsOf(signed, 0);
    expect(field).toMatchObject({ name: 'Approval', signed: false });
    expect(
      await signWithCertificate(signed, signer, {
        now: NOW,
        visible: { place: { kind: 'field', name: 'Approval' }, lines: LINES },
      }),
    ).toEqual({ ok: false, reason: 'failed' });
  });

  it('refuses a field signed already, and a name no signature field has', async () => {
    const signedAlready = (await fieldsOf(signaturesPdf(), 0)).find((f) => f.type === 'signature')!;
    expect(signedAlready.signed).toBe(true);
    for (const [stored, name] of [
      [signaturesPdf(), signedAlready.name],
      [formPdf(), 'applicant.city'],
      [formPdf(), 'nowhere'],
    ] as const)
      expect(
        await signWithCertificate(stored, signer, {
          now: NOW,
          visible: { place: { kind: 'field', name }, lines: LINES },
        }),
      ).toEqual({ ok: false, reason: 'failed' });
  });
});

describe('signing not visibly', () => {
  it('leaves an empty signature field the file shows as it was, with a field of its own', async () => {
    const stored = formPdf();
    const signed = await sign(stored, {});
    await checked(stored, signed);
    const empty = (await fieldsOf(signed, 0)).find((field) => field.type === 'signature')!;
    expect(empty.signed).toBe(false);
    expect(tailText(stored, signed)).toContain('/T (Signature_1)');
  });
});

describe('Lock after signing', () => {
  it('locks every field, the signature carrying the field lock reference', async () => {
    const stored = formPdf();
    const signed = await sign(stored, {
      lock: true,
      visible: { place: { kind: 'box', page: 0, rect: [300, 600, 480, 654] }, lines: LINES },
    });
    await checked(stored, signed);
    const added = tailText(stored, signed);
    expect(added).toContain('/SigFieldLock');
    expect(added).toContain('/TransformMethod /FieldMDP');
    const invisible = await sign(stored, { lock: true });
    await checked(stored, invisible);
    expect(tailText(stored, invisible)).toContain('/SigFieldLock');
  });
});

// signing.md "The visible appearance": On a page the file turns, the box is chosen as the page reads and its lines laid
// out so they read upright; the widget carries `MK` `R` the page's turn, its appearance upright with that turn as its
// `Matrix`, `Rect` the box as it shows.
describe('signing visibly on a page the file turns', () => {
  /** Three Letter pages the file turns 90, 180 and 270, each with its resources, so qpdf finds nothing to repair. */
  const turnedPages = () =>
    rawPdf([
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R 4 0 R 5 0 R] /Count 3 >>',
      ...[90, 180, 270].map(
        (turn) =>
          `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << >> /Rotate ${turn} >>`,
      ),
    ]);
  /** What a page shows inked dark, in its pixels from the top left. */
  function inkedDark(drawn: { width: number; height: number; rgba: Uint8ClampedArray }) {
    let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
    for (let y = 0; y < drawn.height; y += 1)
      for (let x = 0; x < drawn.width; x += 1) {
        const at = (y * drawn.width + x) * 4;
        if (drawn.rgba[at]! < 100 && drawn.rgba[at + 1]! < 100 && drawn.rgba[at + 2]! < 100) {
          left = Math.min(left, x);
          right = Math.max(right, x);
          top = Math.min(top, y);
          bottom = Math.max(bottom, y);
        }
      }
    return { left, top, right, bottom };
  }

  it.each([
    [0, 90, '0 1 -1 0'],
    [1, 180, '-1 0 0 -1'],
    [2, 270, '0 -1 1 0'],
  ] as const)('turns the appearance with page %i, turned %i', async (index, turn, matrix) => {
    const stored = turnedPages();
    // A box 180 wide and 54 high as the page reads it; on the page as the file has it, its bounds.
    const sideways = turn !== 180;
    const rect: Box = sideways ? [200, 300, 254, 480] : [200, 300, 380, 354];
    const signed = await sign(stored, {
      reason: 'I approve',
      visible: { place: { kind: 'box', page: index, rect }, lines: LINES },
    });
    await checked(stored, signed);
    const added = tailText(stored, signed);
    expect(added).toMatch(new RegExp(`/MK\\s*<<\\s*/R ${turn}\\b`));
    expect(added).toContain(`/Matrix [${matrix} `);
    // Its appearance upright in a box 180 wide and 54 high: the box as it reads.
    const boxes = [...added.matchAll(/\/BBox \[([\d.-]+) ([\d.-]+) ([\d.-]+) ([\d.-]+)\]/g)].map(
      (found) => found.slice(1).map(Number),
    );
    expect(boxes.some(([l, b, r, t]) => r! - l! === 180 && t! - b! === 54)).toBe(true);

    // Drawn as the page shows: the lines run across it, wider than they are high.
    const engine = await createPdfEngine({ wasm: readerWasm(), faces: markFaceFiles });
    const opened = await engine.open(signed);
    if (!opened.ok) throw new Error('the signed file did not open');
    const ink = inkedDark((await engine.drawPage(index, 1))!);
    expect(ink.right - ink.left).toBeGreaterThan(ink.bottom - ink.top);
  });

  it('lays out an empty field’s widget by its own MK R', async () => {
    const stored = rawPdf([
      '<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [4 0 R] /SigFlags 0 >> >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << >> /Rotate 90 /Annots [4 0 R] >>',
      '<< /FT /Sig /T (Sign here) /Type /Annot /Subtype /Widget /Rect [200 300 254 480] /P 3 0 R /F 4 /MK << /R 90 >> >>',
    ]);
    const signed = await sign(stored, {
      reason: 'I approve',
      visible: { place: { kind: 'field', name: 'Sign here' }, lines: LINES },
    });
    await checked(stored, signed);
    expect(tailText(stored, signed)).toContain('/Matrix [0 1 -1 0 ');
  });
});
