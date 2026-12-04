// Measures the room's peak memory checking a Participant's signature (docs/specs/035-pdf-documents/signing.md
// "Limits": PDF_PARTICIPANT_SIGNING_MAX_BYTES is set from it). `make <megabytes> <file>` writes a stored file of about
// that size, pages of incompressible pictures; `measure <file>` bakes a highlight and a Text in a mark face over it
// as the room bakes them, signs the bake and judges the signature, then prints the process's peak resident memory
// against its resident memory before. Measure in a fresh process each, against a file of 0 MB for the baseline.
// Run: node --expose-gc --import ../../scripts/ts-source-hooks.mjs scripts/room-bake-memory.ts make 8 /tmp/8.pdf
import { readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { PDF, PdfDict, PdfName, PdfNumber } from '@libpdf/core';
import { Mark } from '../src/mark.ts';
import { PageName } from '../src/page-name.ts';
import { PdfLiveChanges } from '../src/live-changes.ts';
import { markFaceFiles } from '../src/testing/fixtures.ts';
import { readCertificateFile, signWithCertificate } from '../src/engine/certificate-signing.ts';
import { judgeSignatureTail, roomBake } from '../src/engine/room-bake.ts';

/** One page's picture: 256 KB of noise, which no filter makes smaller. */
const SIDE = 295;

async function make(megabytes: number, file: string): Promise<void> {
  const pdf = PDF.create();
  for (let made = 0; made <= megabytes * 1_048_576; made += SIDE * SIDE * 3) {
    const page = pdf.addPage({ width: 612, height: 792 });
    const picture = pdf.createStream(
      {
        Type: PdfName.of('XObject'),
        Subtype: PdfName.of('Image'),
        Width: PdfNumber.of(SIDE),
        Height: PdfNumber.of(SIDE),
        ColorSpace: PdfName.of('DeviceRGB'),
        BitsPerComponent: PdfNumber.of(8),
      },
      randomBytes(SIDE * SIDE * 3),
    );
    page.dict.set('Resources', PdfDict.of({ XObject: PdfDict.of({ Im0: picture }) }));
  }
  writeFileSync(file, await pdf.save({ compressStreams: false }));
}

async function measure(file: string): Promise<void> {
  const stored = new Uint8Array(readFileSync(file));
  const certificate = readFileSync(
    new URL('../src/testing/certificates/signer.p12', import.meta.url),
  );
  const read = await readCertificateFile(new Uint8Array(certificate), 'livedoc', new Date());
  if (!read.ok) throw new Error(read.reason);
  // The stored file's first page is the first object the writer numbers a page.
  const first = (await PDF.load(stored.slice())).getPages()[0].ref.objectNumber;
  const base = {
    page: PageName.ofObject(first),
    colour: '#d93025',
    opacity: 1,
    author: 'Ada',
    createdAt: 1,
  };
  const doc = PdfLiveChanges.load();
  const quads = [[72, 700, 180, 700, 72, 688, 180, 688]] as const;
  PdfLiveChanges.addMark(doc, Mark.highlight({ ...base, id: 'h', quads, text: 'x' })!);
  const rect = [72, 600, 300, 640] as const;
  PdfLiveChanges.addMark(
    doc,
    Mark.text({ ...base, id: 't', rect, words: 'Approved', size: 14, font: 'lora' })!,
  );
  const liveChanges = PdfLiveChanges.encode(doc);
  global.gc?.();
  const before = process.resourceUsage().maxRSS;
  const started = Date.now();
  const baked = await roomBake({ stored, liveChanges, pictures: new Map(), faces: markFaceFiles });
  if (!baked.ok) throw new Error(baked.refusal);
  const bakeMs = Date.now() - started;
  const signed = await signWithCertificate(baked.bytes, read.signer, { now: new Date() });
  if (!signed.ok) throw new Error(signed.reason);
  const tail = signed.bytes.slice(baked.bytes.byteLength);
  const judgeStarted = Date.now();
  const judged = await judgeSignatureTail(baked.bytes, tail);
  if (!judged.ok) throw new Error(judged.found);
  const mb = (kb: number) => (kb / 1024).toFixed(0);
  console.log(
    `[room-bake-memory] stored=${(stored.byteLength / 1_048_576).toFixed(1)}MB bake-ms=${bakeMs} ` +
      `judge-ms=${Date.now() - judgeStarted} rss-before=${mb(before)}MB rss-peak=${mb(process.resourceUsage().maxRSS)}MB`,
  );
}

const [mode, a, b] = process.argv.slice(2);
if (mode === 'make') await make(Number(a), b);
else await measure(a);
