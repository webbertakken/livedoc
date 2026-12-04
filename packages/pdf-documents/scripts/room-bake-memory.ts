// Measures the room's peak memory checking a Participant's signature (docs/specs/035-pdf-documents/signing.md
// "Limits": PDF_PARTICIPANT_SIGNING_MAX_BYTES is set from it). `make <megabytes> <file>` writes a stored file of about
// that size, pages of incompressible pictures (picturePagesPdf); `measure <file>` bakes a highlight and a Text in a mark face over it
// as the room bakes them, signs the bake and judges the signature, then prints the process's peak resident memory
// against its resident memory before. Measure in a fresh process each, against a file of 0 MB for the baseline.
// Run: node --expose-gc --import ../../scripts/ts-source-hooks.mjs scripts/room-bake-memory.ts make 8 /tmp/8.pdf
import { readFileSync, writeFileSync } from 'node:fs';
import { Mark } from '../src/mark.ts';
import { PdfLiveChanges } from '../src/live-changes.ts';
import { markFaceFiles, pageNamesOf, picturePagesPdf } from '../src/testing/fixtures.ts';
import { readCertificateFile, signWithCertificate } from '../src/engine/certificate-signing.ts';
import { judgeSignatureTail, roomBake } from '../src/engine/room-bake.ts';

async function make(megabytes: number, file: string): Promise<void> {
  writeFileSync(file, await picturePagesPdf(megabytes));
}

async function measure(file: string): Promise<void> {
  const stored = new Uint8Array(readFileSync(file));
  const certificate = readFileSync(
    new URL('../src/testing/certificates/signer.p12', import.meta.url),
  );
  const read = await readCertificateFile(new Uint8Array(certificate), 'livedoc', new Date());
  if (!read.ok) throw new Error(read.reason);
  const [first] = await pageNamesOf(stored);
  const base = {
    page: first,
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
