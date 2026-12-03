// docs/specs/035-pdf-documents/comments.md "In the file": a thread written into the baked file as Acrobat writes one.
// The first comment in its mark's `Contents` where the mark has no words of its own and its maker wrote it, else the
// first reply; replies as `Text` with `IRT`, `RT /R`, hidden from the page by an empty appearance; a resolved thread
// as a hidden state reply; a closed `Popup` on LiveDoc's mark; a thread on a gone mark not written, counted.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PDF, PdfDict, PdfNumber, PdfRef, type PdfArray, type PDFPage } from '@libpdf/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { blobKeyOf, type OfficeComment } from '@livedoc/document';
import type { BakeResult, PdfEngine } from '../engine-contract';
import { PdfLiveChanges, type PdfStored } from '../live-changes';
import { Mark } from '../mark';
import type { PageName } from '../page-name';
import type { PdfThreadState } from '../thread-states';
import { PdfThreads } from '../threads';
import { readerWasm, textPdf } from '../testing/fixtures';
import { createPdfEngine } from './index';
import { LIVEDOC_ENTRY, POPUP_SIZE_PT, REPLY_FLAGS, STATE_FLAGS } from './write-threads';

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

type ThreadAsked = {
  mark: string;
  comments: OfficeComment[];
  resolved?: boolean;
  states?: PdfThreadState[];
};

/** Bakes the marks with each thread begun on its mark, its replies after, resolved where asked, over what the engine
 *  has open. */
async function bakeOn(
  on: PdfEngine,
  marks: readonly Mark[],
  threads: readonly ThreadAsked[],
  stored?: PdfStored,
) {
  const doc = PdfLiveChanges.load();
  if (stored) PdfLiveChanges.setStored(doc, stored);
  for (const mark of marks) PdfLiveChanges.addMark(doc, mark);
  for (const { mark, comments, resolved, states = [] } of threads) {
    PdfThreads.begin(doc, mark, comments[0]!, null);
    for (const reply of comments.slice(1)) PdfThreads.reply(doc, mark, reply, null);
    for (const state of states) PdfThreads.give(doc, mark, state, null);
    if (resolved) PdfThreads.resolve(doc, mark, true, null);
  }
  logged.length = 0;
  const result: BakeResult = await on.bake(PdfLiveChanges.encode(doc));
  if (!result.ok) throw new Error(result.refusal);
  const pdf = await PDF.load(result.bytes.slice());
  return { pdf, page: pdf.getPages()[0]!, bytes: result.bytes };
}

const bake = (marks: readonly Mark[], threads: readonly ThreadAsked[]) =>
  bakeOn(engine, marks, threads);

/** Bakes the threads over a file an earlier bake wrote, now the stored file as a room's replacement leaves it: its
 *  marks the file's own, the threads it holds said (live-editing-and-storage.md "Replacing the stored file"). */
async function rebake(stored: Uint8Array<ArrayBuffer>, threads: readonly ThreadAsked[]) {
  const again = await createPdfEngine({ wasm: readerWasm(), log: (line) => logged.push(line) });
  const opened = await again.open(stored);
  if (!opened.ok) throw new Error('the baked file did not open');
  const blob = await blobKeyOf(stored);
  return bakeOn(again, [], threads, { blob, pages: opened.pages.length, holdsThreads: true });
}

/** How many annotations of the page carry the name. */
const countOf = (page: PDFPage, name: string) =>
  page.getAnnotations().filter((annotation) => annotation.name === name).length;

/** The pop-ups the page lists, which the page's annotations leave out. */
const popupsOf = (pdf: PDF, page: PDFPage) =>
  (page.dict.getArray('Annots', pdf.getObject.bind(pdf))?.toArray() ?? []).filter((entry) => {
    const dict = entry instanceof PdfRef ? pdf.getObject(entry) : entry;
    return dict instanceof PdfDict && dict.getName('Subtype')?.value === 'Popup';
  }).length;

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

  it('writes each state given as a hidden state reply naming its giver, in order, and no resolving one', async () => {
    const by = { name: 'Bo', key: 'k-bo' };
    const { page } = await bake(
      [highlight()],
      [
        {
          mark: 'hl',
          comments: [comment('c1', 'Fixed?', T0)],
          states: [
            { id: 's1', state: 'Rejected', at: T0 + 1000, by },
            { id: 's2', state: 'Accepted', at: T0 + 2000, by },
          ],
        },
      ],
    );
    const named = byName(page);
    const [rejected, accepted] = [named.get('hl/state/s1')!, named.get('hl/state/s2')!];
    expect([text(rejected, 'State'), text(accepted, 'State')]).toEqual(['Rejected', 'Accepted']);
    expect(text(accepted, 'StateModel')).toBe('Review');
    expect(text(accepted, 'T')).toBe('Bo');
    expect(text(accepted, 'CreationDate')).toBe('D:20261121140205Z');
    expect(accepted.getNumber('F')?.value).toBe(STATE_FLAGS);
    expect(text(accepted.getDict(LIVEDOC_ENTRY), 'State')).toBe('s2');
    expect(named.has('hl/resolved')).toBe(false);
    const order = page.getAnnotations().map((a) => a.name);
    expect(order.indexOf('hl/state/s1')).toBeLessThan(order.indexOf('hl/state/s2'));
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
    const reader = await createPdfEngine({ wasm: readerWasm(), log: () => {} });
    const reopened = await reader.open(bytes);
    if (!reopened.ok) throw new Error('the baked file did not open');
    const read = await reader.fileMarks(0);
    expect(read.filter((m) => m.mark).map((m) => m.id)).toEqual(['hl']);
  });

  describe('over a file an earlier bake wrote', () => {
    const thread = (resolved: boolean, last = 'Thanks'): ThreadAsked => ({
      mark: 'hl',
      comments: [
        comment('c1', 'Is this right?', T0),
        comment('c2', 'Yes', T0 + 1000, bo),
        comment('c3', last, T0 + 2000),
      ],
      resolved,
    });

    it('writes each comment once: the first kept in Contents, replies written over by NM', async () => {
      const first = await bake([highlight()], [thread(true)]);
      const { pdf, page } = await rebake(first.bytes, [thread(true, 'Thanks, fixed')]);
      const named = byName(page);
      expect(text(named.get('hl'), 'Contents')).toBe('Is this right?');
      expect(text(named.get('hl')!.getDict(LIVEDOC_ENTRY), 'Comment')).toBe('c1');
      expect(['c1', 'c2', 'c3', 'hl/resolved'].map((name) => countOf(page, name))).toEqual([
        0, 1, 1, 1,
      ]);
      expect(text(named.get('c3'), 'Contents')).toBe('Thanks, fixed');
      expect(popupsOf(pdf, page)).toBe(1);
      expect(logged).toContain('[pdf] threads-written count=1 replies=2 lost=0');
    });

    it('removes the state reply when reopened and what LiveDoc wrote for a comment now gone', async () => {
      const first = await bake([highlight()], [thread(true)]);
      const { page } = await rebake(first.bytes, [
        { mark: 'hl', comments: [comment('c1', 'Is this right?', T0)] },
      ]);
      expect(['c2', 'c3', 'hl/resolved'].map((name) => countOf(page, name))).toEqual([0, 0, 0]);
      expect(text(byName(page).get('hl'), 'Contents')).toBe('Is this right?');
    });

    it('writes a state over by NM, and removes one let go', async () => {
      const by = { name: 'Bo', key: 'k-bo' };
      const s1: PdfThreadState = { id: 's1', state: 'Rejected', at: T0 + 5000, by };
      const s2: PdfThreadState = { id: 's2', state: 'Accepted', at: T0 + 6000, by };
      const first = await bake([highlight()], [{ ...thread(false), states: [s1, s2] }]);
      const { page } = await rebake(first.bytes, [{ ...thread(false), states: [s2] }]);
      expect(['hl/state/s1', 'hl/state/s2'].map((name) => countOf(page, name))).toEqual([0, 1]);
    });

    it('takes the words of a thread now gone out of its mark, with its private entry', async () => {
      const first = await bake([highlight()], [thread(false)]);
      const { page } = await rebake(first.bytes, []);
      const mark = byName(page).get('hl')!;
      expect(text(mark, 'Contents')).toBeUndefined();
      expect(mark.has(LIVEDOC_ENTRY)).toBe(false);
      expect(['c2', 'c3'].map((name) => countOf(page, name))).toEqual([0, 0]);
    });

    it('writes the first comment on a mark that holds words of its own once, as a reply', async () => {
      const typed = Mark.text({
        ...base('tx'),
        rect: [300, 300, 400, 330],
        words: 'Hi',
        size: 12,
      })!;
      const asked = [{ mark: 'tx', comments: [comment('t1', 'About this box', T0)] }];
      const first = await bake([typed], asked);
      const { page } = await rebake(first.bytes, asked);
      expect(text(byName(page).get('tx'), 'Contents')).toBe('Hi');
      expect(countOf(page, 't1')).toBe(1);
    });

    it("never removes a reply the file's own software wrote", async () => {
      const first = await bake([highlight()], [thread(false)]);
      const theirs = await PDF.load(first.bytes.slice());
      for (const annotation of theirs.getPages()[0]!.getAnnotations())
        if (annotation.name === 'c2') annotation.dict.delete(LIVEDOC_ENTRY);
      const stored = new Uint8Array(await theirs.save({ incremental: true }));
      const { page } = await rebake(stored, []);
      expect(countOf(page, 'c2')).toBe(1);
      expect(countOf(page, 'c3')).toBe(0);
    });
  });

  // saving.md "The validators' claim": a file with threads passes qpdf --check, where the tool is installed.
  it('passes qpdf --check with replies, a state and a pop-up written, and baked again over them', async ({
    skip,
  }) => {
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
    const again = await rebake(bytes, [{ mark: 'hl', comments: [comment('c1', 'A', T0)] }]);
    for (const [name, written] of [
      ['baked.pdf', bytes],
      ['rebaked.pdf', again.bytes],
    ] as const) {
      const file = join(mkdtempSync(join(tmpdir(), 'pdf-threads-')), name);
      writeFileSync(file, written);
      expect(() => execFileSync('qpdf', ['--check', file], { stdio: 'pipe' })).not.toThrow();
    }
  });
});
