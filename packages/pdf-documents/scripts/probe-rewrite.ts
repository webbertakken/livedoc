import { createHash } from 'node:crypto';
import { BoxText } from '../src/box-text';
import { readerWasm, textPdf } from '../src/testing/fixtures';
import { startReader, PdfReader } from '../src/engine/reader';
import { ReaderFile } from '../src/engine/reader-file';
import { layTextEdit, applyTextEdits } from '../src/engine/text-edits';

const pdfium = await startReader(readerWasm());
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
if (!existsSync('/tmp/probe-stored.pdf')) writeFileSync('/tmp/probe-stored.pdf', await textPdf(1));
const stored = new Uint8Array(readFileSync('/tmp/probe-stored.pdf'));
const reader = new PdfReader(pdfium);
reader.open(stored);
const box = reader.pageTextBoxes(0)!.boxes[0]!;
console.log('box', box.text, box.fragments);

function save(file: ReaderFile): Uint8Array {
  const p = file.p;
  const w = p.PDFiumExt_OpenFileWriter();
  p.PDFiumExt_SaveAsCopy(file.doc, w);
  const size = p.PDFiumExt_GetFileWriterSize(w);
  const buf = file.alloc(size);
  p.PDFiumExt_GetFileWriterData(w, buf, size);
  const out = file.heap.slice(buf, buf + size);
  file.free(buf);
  p.PDFiumExt_CloseFileWriter(w);
  return out;
}

for (let n = 0; n < 2; n += 1) {
  const file = new ReaderFile(pdfium);
  file.load(stored, ''); file.count = pdfium.FPDF_GetPageCount(file.doc);
  const laid = layTextEdit(file, { page: 0, lines: box.lines, text: BoxText.of([{ text: 'Hello there, edited', look: box.fragments[0]! }]) })!;
  file.textEdits = new Map([[0, [laid.held]]]);
  file.withPage(0, (page) => {
    applyTextEdits(file, 0, page);
    console.log('generate', pdfium.FPDFPage_GenerateContent(page));
  });
  const out = save(file);
  console.log(n, out.length, createHash('sha256').update(out).digest('hex').slice(0, 16));
  const text = Buffer.from(out).toString('latin1');
  console.log(text.match(/\/ID\s*\[[^\]]*\]/)?.[0], 'storedID', Buffer.from(stored).toString('latin1').match(/\/ID\s*\[[^\]]*\]/)?.[0]);
  console.log(text.match(/\d+ 0 obj\s*<<\s*\/Type\s*\/Page\b/g), Buffer.from(stored).toString('latin1').match(/\d+ 0 obj\s*<<\s*\/Type\s*\/Page\b/g));
  if (n === 1) (await import('node:fs')).writeFileSync('/tmp/probe-rewrite.pdf', out);
  file.close();
}
