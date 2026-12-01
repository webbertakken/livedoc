// docs/specs/035-pdf-documents/comments.md "In the file": a thread written into the baked file as Acrobat writes one.
// The first comment in its mark's `Contents` where the mark has no words of its own and its maker wrote it, else the
// first reply; replies as `Text` with `IRT`, `RT /R`, hidden from the page by an empty appearance; a resolved thread
// as a hidden state reply; a closed `Popup` on LiveDoc's mark; a thread on a gone mark not written, counted.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PDF, PdfNumber, type PdfArray, type PdfDict, type PDFPage } from '@libpdf/core';
import { beforeAll, describe, expect, it } from 'vitest';
import type { OfficeComment } from '@livedoc/document';
import type { BakeResult, PdfEngine } from '../engine-contract';
import { PdfLiveChanges } from '../live-changes';
import { Mark } from '../mark';
import type { PageName } from '../page-name';
import { PdfThreads } from '../threads';
import { readerWasm, textPdf } from '../testing/fixtures';
import { createPdfEngine } from './index';
import { POPUP_SIZE_PT, REPLY_FLAGS, STATE_FLAGS } from './write-threads';

let engine: PdfEngine;
let pages: readonly { name: PageName }[];
const logged: string[] = [];

beforeAll(async () => {
  engine = await createPdfEngine({ wasm: readerWasm(), log: (line) => logged.push(line) });
  const opened = await engine.open(await textPdf(2));
  if (!opened.ok) throw new Error('the fixture did not open');
  pages = opened.pages;
});

const T0 = Date.UTC(2026, 10, 21, 14, 2, 3);
const ada = { key: 'k-ada', name: 'Ada', colour: '#112233' };
const bo = { key: 'k-bo', name: 'Bo', colour: '#445566' };
const comment = (
  id: string,
  text: string,
  at: number,
  author = ada,
  extra = {},
): OfficeComment => ({
  id,
  text,
  at,
  author,
  ...extra,
});
const base = (id: string) => ({
  id,
  page: pages[0]!.name,
  colour: '#fdf1a9',
  opacity: 1,
  author: 'Ada',
  authorKey: 'k-ada',
  createdAt: T0,
});
const highlight = (id = 'hl') =>
  Mark.highlight({
    ...base(id),
    quads: [[72, 724, 180, 724, 72, 712, 180, 712]],
    text: 'The quick',
  })!;

/** Bakes the marks with each thread begun on its mark, its replies after, resolved where asked. */
async function bake(
  marks: readonly Mark[],
  threads: readonly { mark: string; comments: OfficeComment[]; resolved?: boolean }[],
) {
  const doc = PdfLiveChanges.load();
  for (const mark of marks) PdfLiveChanges.addMark(doc, mark);
  for (const { mark, comments, resolved } of threads) {
    PdfThreads.begin(doc, mark, comments[0]!, null);
    for (const reply of comments.slice(1)) PdfThreads.reply(doc, mark, reply, null);
    if (resolved) PdfThreads.resolve(doc, mark, true, null);
  }
  logged.length = 0;
  const result: BakeResult = await engine.bake(PdfLiveChanges.encode(doc));
  if (!result.ok) throw new Error(result.refusal);
  const pdf = await PDF.load(result.bytes.slice());
  return { pdf, page: pdf.getPages()[0]!, bytes: result.bytes };
}

const byName = (page: PDFPage) =>
  new Map(page.getAnnotations().map((annotation) => [annotation.name, annotation.dict]));
const text = (dict: PdfDict | undefined, key: string) => dict?.getString(key)?.asString();
const numbers = (array: PdfArray | undefined) =>
  (array?.toArray() ?? []).map((n) => (n instanceof PdfNumber ? n.value : NaN));
const repliesTo = (page: PDFPage, mark: PdfDict) =>
  page
    .getAnnotations()
    .filter((a) => {
      const irt = a.dict.get('IRT');
      return (
        irt !== undefined && page.getAnnotations().some((b) => b.ref === irt && b.dict === mark)
      );
    })
    .map((a) => a.dict);

describe('writing threads into the file', () => {
  it("writes the first comment in its own highlight's Contents and each reply as Acrobat does, in order", async () => {
    const { page } = await bake(
      [highlight()],
      [
        {
          mark: 'hl',
          comments: [
            comment('c1', 'Is this right?', T0 + 1000),
            comment('c2', 'Yes, @Bo checked', T0 + 2000, bo),
            comment('c3', 'Thanks', T0 + 3000, ada, { edited: T0 + 4000 }),
          ],
        },
      ],
    );
    const named = byName(page);
    const mark = named.get('hl')!;
    expect(text(mark, 'Contents')).toBe('Is this right?');
    expect(text(mark, 'T')).toBe('Ada');
    const [first, second] = [named.get('c2')!, named.get('c3')!];
    expect(named.has('c1')).toBe(false);
    for (const reply of [first, second]) {
      expect(reply.getName('Subtype')?.value).toBe('Text');
      expect(reply.getName('RT')?.value).toBe('R');
      expect(reply.getName('Name')?.value).toBe('Comment');
      expect(reply.getNumber('F')?.value).toBe(REPLY_FLAGS);
      expect(numbers(reply.getArray('Rect'))).toEqual(numbers(mark.getArray('Rect')));
      const appearance = reply.getDict('AP')?.get('N');
      expect(appearance).toBeDefined();
    }
    expect(repliesTo(page, mark)).toEqual([first, second]);
    expect([text(first, 'Contents'), text(first, 'T'), text(first, 'CreationDate')]).toEqual([
      'Yes, @Bo checked',
      'Bo',
      'D:20261121140205Z',
    ]);
    expect(text(first, 'M')).toBe('D:20261121140205Z');
    expect(text(second, 'M')).toBe('D:20261121140207Z');
    expect(logged).toContain('[pdf] threads-written count=1 replies=2 lost=0');
  });

  it("writes every comment as a reply on a Text and on someone else's mark", async () => {
    const typed = Mark.text({ ...base('tx'), rect: [300, 300, 400, 330], words: 'Hi', size: 12 })!;
    const others = { ...highlight('theirs'), authorKey: 'k-bo', author: 'Bo' };
    const { page } = await bake(
      [typed, others],
      [
        { mark: 'tx', comments: [comment('t1', 'About this box', T0)] },
        { mark: 'theirs', comments: [comment('o1', 'About your highlight', T0)] },
      ],
    );
    const named = byName(page);
    expect(text(named.get('tx'), 'Contents')).toBe('Hi');
    expect(text(named.get('t1'), 'Contents')).toBe('About this box');
    expect(text(named.get('theirs'), 'Contents')).toBeUndefined();
    expect(text(named.get('o1'), 'Contents')).toBe('About your highlight');
  });

  it('writes a resolved thread as a hidden Completed state reply, and none for an open one', async () => {
    const { page } = await bake(
      [highlight('done'), highlight('open')],
      [
        {
          mark: 'done',
          comments: [comment('d1', 'Fixed?', T0), comment('d2', 'Yes', T0 + 60_000)],
          resolved: true,
        },
        { mark: 'open', comments: [comment('p1', 'Pending', T0)] },
      ],
    );
    const named = byName(page);
    const state = named.get('done/resolved')!;
    expect(text(state, 'StateModel')).toBe('Review');
    expect(text(state, 'State')).toBe('Completed');
    expect(state.getNumber('F')?.value).toBe(STATE_FLAGS);
    expect(text(state, 'M')).toBe('D:20261121140303Z');
    expect(text(state, 'T')).toBeUndefined();
    expect(named.has('open/resolved')).toBe(false);
  });

  it("gives LiveDoc's mark with a thread a closed Popup at its top right, inside the page", async () => {
    const { pdf, page } = await bake(
      [highlight()],
      [{ mark: 'hl', comments: [comment('c1', 'Hi', T0)] }],
    );
    const mark = byName(page).get('hl')!;
    const popup = pdf.getObject(mark.getRef('Popup')!) as PdfDict;
    expect(numbers(popup.getArray('Rect')).length).toBe(4);
    expect(popup.getName('Subtype')?.value).toBe('Popup');
    expect(popup.getBool('Open')?.value).toBe(false);
    const [left, bottom, right, top] = numbers(popup.getArray('Rect'));
    expect([right! - left!, top! - bottom!]).toEqual([...POPUP_SIZE_PT]);
    expect(right).toBeLessThanOrEqual(612);
    expect(top).toBeLessThanOrEqual(792);
  });

  it('writes no thread whose mark is gone, counting it lost', async () => {
    const { page } = await bake([], [{ mark: 'gone', comments: [comment('g1', 'Orphan', T0)] }]);
    expect(byName(page).has('g1')).toBe(false);
    expect(logged).toContain('[pdf] threads-written count=0 replies=0 lost=1');
  });

  it('opens the baked file with its marks alone: no reply or state reads as a mark', async () => {
    const { bytes } = await bake(
      [highlight()],
      [
        {
          mark: 'hl',
          comments: [comment('c1', 'A', T0), comment('c2', 'B', T0 + 1)],
          resolved: true,
        },
      ],
    );
    const reopened = await engine.open(bytes);
    if (!reopened.ok) throw new Error('the baked file did not open');
    const read = await engine.fileMarks(0);
    expect(read.filter((m) => m.mark).map((m) => m.id)).toEqual(['hl']);
  });

  // saving.md "The validators' claim": a file with threads passes qpdf --check, where the tool is installed.
  it('passes qpdf --check with replies, a state and a pop-up written', async ({ skip }) => {
    try {
      execFileSync('qpdf', ['--version'], { stdio: 'ignore' });
    } catch {
      skip("qpdf is not installed here; CI's office job runs it");
    }
    const { bytes } = await bake(
      [highlight()],
      [
        {
          mark: 'hl',
          comments: [comment('c1', 'A', T0), comment('c2', 'B', T0 + 1)],
          resolved: true,
        },
      ],
    );
    const file = join(mkdtempSync(join(tmpdir(), 'pdf-threads-')), 'baked.pdf');
    writeFileSync(file, bytes);
    expect(() => execFileSync('qpdf', ['--check', file], { stdio: 'pipe' })).not.toThrow();
  });
});
