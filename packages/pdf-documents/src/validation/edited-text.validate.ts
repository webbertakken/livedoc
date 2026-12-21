// Edited text in the second renderer (docs/specs/035-pdf-documents/editing-text.md "In the file"; saving.md "The
// validators' claim"): a page whose text boxes were typed in, formatted, set partly in a document font and made a
// list, baked as a rewrite, draws in PDF.js as the engine draws it, within the corpus's render tolerance. What the
// engine writes is read by another reader as LiveDoc shows it. Run by `pnpm --filter @livedoc/pdf-documents
// validate:files`, in CI's Office files job.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type { BoxText } from '../box-text';
import { createPdfEngine } from '../engine/index';
import type { PdfEngine } from '../engine-contract';
import { PdfLiveChanges } from '../live-changes';
import { PdfChange, PdfChangeset } from '../pdf-change';
import { TextBoxEntry } from '../text-box-entry';
import { columnsPdf, markFaceFiles, readerWasm } from '../testing/fixtures';
import { fetchPdfCorpus } from './fetched-corpus';
import { differingShare, drawnByPdfjs, RENDER_TOLERANCE_PERCENT } from './second-renderer';

const OUT = mkdtempSync(join(tmpdir(), 'livedoc-edited-text-'));

let engine: PdfEngine;

beforeAll(async () => {
  fetchPdfCorpus();
  engine = await createPdfEngine({ wasm: readerWasm(), faces: markFaceFiles });
});

/** Page one as the engine draws it, and as PDF.js draws the same bytes, and the share of pixels they differ on. */
async function compared(name: string, bytes: Uint8Array<ArrayBuffer>) {
  const opening = await engine.open(bytes);
  if (!opening.ok) throw new Error(`${name} did not open`);
  const own = (await engine.drawPage(0, 1))!;
  const path = join(OUT, name);
  writeFileSync(path, bytes);
  const second = drawnByPdfjs(path, own);
  if (typeof second === 'string') throw new Error(`the second renderer ${second} ${name}`);
  return differingShare(own, second);
}

describe('edited text in the second renderer', () => {
  it('draws a page typed in, formatted, set in a document font and made a list as the engine does', async () => {
    const stored = await columnsPdf();
    const unedited = await compared('unedited.pdf', stored);
    const opening = await engine.open(stored);
    if (!opening.ok) throw new Error('the columns fixture did not open');
    const page = opening.pages[0]!.name;
    const [heading, left] = (await engine.pageTextBoxes(0))!.boxes;
    const headingLook = heading!.fragments[0]!;
    const leftLook = left!.fragments[0]!;
    // The heading a list: bold, coloured and underlined runs, and an Ω the page's Helvetica lacks.
    const listed: BoxText = [
      { text: '• Edited heading, ', look: headingLook },
      { text: 'bold', look: headingLook, format: { bold: true } },
      { text: ' and ', look: headingLook },
      { text: 'red', look: headingLook, format: { colour: '#d93025', underline: true } },
      { text: ' Ω\n\t• and an indented item', look: headingLook },
    ];
    // The left column retyped, reflowed within its width, a run larger.
    const retyped: BoxText = [
      { text: 'A column typed again from its start, ', look: leftLook },
      { text: 'a run set larger', look: leftLook, format: { size: 14 } },
      { text: ', and words that run on across its lines.', look: leftLook },
    ];
    const doc = PdfLiveChanges.load();
    PdfChangeset.apply(doc, [
      PdfChange.editTextBox(page, TextBoxEntry.of(heading!.lines, listed)),
      PdfChange.editTextBox(page, TextBoxEntry.of(left!.lines, retyped)),
    ]);
    const result = await engine.bake(PdfLiveChanges.encode(doc));
    if (!result.ok) throw new Error(result.refusal);
    const edited = await compared('edited.pdf', result.bytes);
    // The file the engine opened last is the edited one: its words are the edit's.
    const texts = (await engine.pageTextBoxes(0))!.boxes.map((box) => box.text).join(' ');
    expect(texts).toContain('Edited heading, bold and red');
    expect(texts).toContain('a run set larger');
    expect(edited).toBeLessThan(RENDER_TOLERANCE_PERCENT);
    // The edit adds little to how far the two readers stand apart already on the file as stored.
    expect(edited - unedited).toBeLessThan(RENDER_TOLERANCE_PERCENT / 2);
  });
});
