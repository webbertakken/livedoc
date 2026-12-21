import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import type { BlobKey } from '@livedoc/document';
import { FieldBehaviour } from '../field-scripts';
import type { PageField } from '../file-field';
import { PdfLiveChanges } from '../live-changes';
import { COMMENT_LOOK, MadeMarks, NOTE_LOOK, TEXT_MARK_LOOKS } from '../made-marks';
import { Mark } from '../mark';
import { PageName } from '../page-name';
import { pageOf } from '../testing/page-texts';
import { PdfThreads } from '../threads';
import { applyPdfChangeset, revertPdfChangeset, type PdfChangesetInput } from './apply';
import { parsePdfOps } from './parse';

// agents.md "Changesets", "How a changeset is written": each operation applies, merges with a person's change made
// meanwhile, and reverts; each rejection is named and writes nothing.

const P1 = PageName.ofObject(3);
const P2 = PageName.ofObject(9);
const STORED = { blob: 'a'.repeat(64) as BlobKey, pages: 2 };
const AUTHOR = { key: 'k-agent', name: 'Ada', colour: '#336699' };
const BOX: [number, number, number, number] = [0, 0, 612, 792];

const PAGES = [
  {
    name: P1,
    text: pageOf([
      { text: 'The late fee is ten euros', x: 72, y: 700 },
      { text: 'Total due on signing', x: 72, y: 680 },
    ]),
    box: BOX,
    turn: 0 as const,
  },
  {
    name: P2,
    text: pageOf([{ text: 'Total paid in full', x: 72, y: 700 }]),
    box: BOX,
    turn: 0 as const,
  },
];

const field = (over: Partial<PageField>): PageField => ({
  id: 'o:12',
  name: 'name',
  type: 'text',
  rect: [10, 20, 110, 40],
  value: '',
  on: null,
  onValue: '',
  options: [],
  label: '',
  readOnly: false,
  required: false,
  hidden: false,
  visibility: 'visible',
  multiline: false,
  comb: false,
  maxLength: 0,
  password: false,
  signed: false,
  severalChoices: false,
  ownValue: false,
  behaviour: FieldBehaviour.none(),
  ...over,
});

const FIELDS: PageField[] = [
  field({ name: 'name', maxLength: 5 }),
  field({ name: 'agree', type: 'tick-box', on: false, onValue: 'Yes' }),
  field({ name: 'size', type: 'radio', on: false, onValue: 'Small' }),
  field({ name: 'size', type: 'radio', on: false, onValue: 'Large' }),
  field({ name: 'city', type: 'dropdown', options: [{ label: 'Delft', chosen: false }] }),
  field({
    name: 'langs',
    type: 'list',
    severalChoices: true,
    options: [
      { label: 'en', chosen: false },
      { label: 'nl', chosen: false },
    ],
  }),
  field({ name: 'mood', type: 'list', options: [{ label: 'calm', chosen: false }] }),
  field({
    name: 'amount',
    behaviour: {
      ...FieldBehaviour.none(),
      check: { kind: 'number', sepStyle: 0 },
      range: { least: 0, most: 100 },
    },
  }),
  field({ name: 'sig', type: 'signature' }),
  field({ name: 'locked', readOnly: true }),
  field({ name: 'photo', type: 'picture' }),
  field({ name: 'go', type: 'button' }),
];

let ids = 0;
const input = (text: string, over: Partial<PdfChangesetInput> = {}): PdfChangesetInput => {
  const read = parsePdfOps(text);
  if (!read.ok) throw new Error(read.message);
  return {
    state: [],
    stored: STORED,
    pages: PAGES,
    fields: FIELDS,
    fileMarks: [],
    storedFile: {
      names: [P1, P2],
      turns: new Map([
        [P1, 0],
        [P2, 0],
      ]),
    },
    outline: [],
    fileLabels: null,
    signed: false,
    ops: read.ops,
    author: AUTHOR,
    edits: true,
    now: 1000,
    newId: () => `id${String(++ids).padStart(6, '0')}`,
    ...over,
  };
};

const applied = (text: string, over: Partial<PdfChangesetInput> = {}) => {
  const result = applyPdfChangeset(input(text, over));
  if (!result.ok) throw new Error(`${result.error}: ${result.message}`);
  return result;
};

const refusedBy = (text: string, over: Partial<PdfChangesetInput> = {}) => {
  const result = applyPdfChangeset(input(text, over));
  if (result.ok) throw new Error('applied');
  return result;
};

const stateAfter = (update: Uint8Array | null, before: readonly Uint8Array[] = []) =>
  PdfLiveChanges.load([...before, ...(update ? [update] : [])]);

describe('applyPdfChangeset', () => {
  it('marks the one occurrence of text, on the page given', () => {
    const done = applied(
      'highlight "late fee"\nunderline "Total" --page 2\nstrikethrough "ten euros"',
    );
    const doc = stateAfter(done.update);
    const marks = PdfLiveChanges.marks(doc);
    expect(marks.map((mark) => [mark.kind, mark.page, 'text' in mark && mark.text])).toEqual([
      ['highlight', P1, 'late fee'],
      ['underline', P2, 'Total'],
      ['strikeout', P1, 'ten euros'],
    ]);
    expect(marks[0]).toMatchObject({
      colour: TEXT_MARK_LOOKS.highlight.colour,
      author: 'Ada',
      authorKey: 'k-agent',
    });
    expect(PdfLiveChanges.stored(doc)).toEqual(STORED);
    expect(done.results[0]).toMatch(/^highlighted id\d{4,} page 1 "late fee"$/);
    expect(done.results.slice(1).map((line) => line.replace(/id\d+ /, 'REF '))).toEqual([
      'underlined REF page 2 "Total"',
      'struck through REF page 1 "ten euros"',
    ]);
  });

  it('refuses text found nowhere, more than once, or on a page past the file', () => {
    expect(refusedBy('highlight "late fee"\nhighlight "missing"')).toMatchObject({
      error: 'text_not_found',
      line: 2,
      message: '"missing" is nowhere in the PDF',
    });
    expect(refusedBy('highlight "Total"')).toMatchObject({
      error: 'text_ambiguous',
      occurrences: [
        { page: 1, line: 'Total due on signing' },
        { page: 2, line: 'Total paid in full' },
      ],
    });
    expect(refusedBy('highlight "Total" --page 3')).toMatchObject({ error: 'page_not_found' });
    expect(refusedBy('note page 4 1 1 "x"')).toMatchObject({ error: 'page_not_found' });
    expect(refusedBy('highlight "late" --page 2').message).toBe(
      '"late" is nowhere on page 2 in the PDF',
    );
  });

  it('places a note on text and at a place from the page’s top left, each with its thread', () => {
    const done = applied('note "late fee" "Why so high?"\nnote page 2 100 50 "Here"');
    const doc = stateAfter(done.update);
    const [onText, atPlace] = PdfLiveChanges.marks(doc);
    expect(onText).toMatchObject({ kind: 'note', page: P1, colour: NOTE_LOOK.colour });
    expect(atPlace).toMatchObject({ kind: 'note', page: P2, rect: [100, 722, 120, 742] });
    expect(PdfThreads.one(doc, onText!.id)?.comments[0]).toMatchObject({ text: 'Why so high?' });
    expect(done.threads).toEqual([onText!.id, atPlace!.id]);
  });

  it('comments on text, highlighting it, and replies by a ref, beginning a thread where none is', () => {
    const first = applied('comment "late fee" "Too high?"');
    const doc = stateAfter(first.update);
    const [mark] = PdfLiveChanges.marks(doc);
    expect(mark).toMatchObject({ kind: 'highlight', colour: COMMENT_LOOK.colour });
    const state = [first.update!];
    const reply = applied(`comment ${mark!.id.slice(0, 6)} "Agreed"`, { state });
    expect(reply.results).toEqual([`replied ${mark!.id.slice(0, 6)}`]);
    expect(
      PdfThreads.one(stateAfter(reply.update, state), mark!.id)?.comments.map((c) => c.text),
    ).toEqual(['Too high?', 'Agreed']);
    const onFileMark = applied('comment o:44 "On the file’s own"', {
      fileMarks: [{ id: 'o:44', locked: false }],
    });
    expect(onFileMark.threads).toEqual(['o:44']);
  });

  it('resolves and reopens a thread, saying when it is so already', () => {
    const first = applied('comment "late fee" "Too high?"');
    const [mark] = PdfLiveChanges.marks(stateAfter(first.update));
    const ref = mark!.id;
    const resolved = applied(`resolve ${ref}\nresolve ${ref}\nreopen ${ref}\nreopen ${ref}`, {
      state: [first.update!],
    });
    expect(resolved.results).toEqual([
      `resolved ${ref}`,
      `already resolved ${ref}`,
      `reopened ${ref}`,
      `already open ${ref}`,
    ]);
    expect(refusedBy(`resolve nothing`)).toMatchObject({ error: 'ref_not_found' });
    const highlight = applied('highlight "ten euros"');
    const [plain] = PdfLiveChanges.marks(stateAfter(highlight.update));
    expect(refusedBy(`resolve ${plain!.id}`, { state: [highlight.update!] })).toMatchObject({
      error: 'ref_not_found',
      message: `${plain!.id} has no thread`,
    });
  });

  it('removes the token’s own mark, and another’s or the file’s only at edit', () => {
    const doc = PdfLiveChanges.load();
    PdfLiveChanges.setStored(doc, STORED);
    const theirs = Mark.highlight({
      id: 'theirs01',
      page: P1,
      quads: [[1, 2, 3, 2, 1, 1, 3, 1]],
      text: 'x',
      ...TEXT_MARK_LOOKS.highlight,
      author: 'Lin',
      authorKey: 'k-lin',
      createdAt: 1,
    })!;
    const locked = { ...theirs, id: 'locked01', locked: true } as Mark;
    PdfLiveChanges.addMark(doc, theirs);
    PdfLiveChanges.addMark(doc, locked);
    const state = [PdfLiveChanges.encode(doc)];
    const own = applied('highlight "ten euros"', { state, edits: false });
    const mine = PdfLiveChanges.marks(stateAfter(own.update, state)).find(
      (m) => m.author === 'Ada',
    );
    const after = [...state, own.update!];
    expect(applied(`remove ${mine!.id}`, { state: after, edits: false }).results).toEqual([
      `remove ${mine!.id}`.replace('remove', 'removed'),
    ]);
    expect(refusedBy('remove theirs01', { state, edits: false })).toMatchObject({
      error: 'level_too_low',
    });
    expect(
      PdfLiveChanges.marks(stateAfter(applied('remove theirs01', { state }).update, state)).map(
        (m) => m.id,
      ),
    ).toEqual(['locked01']);
    expect(refusedBy('remove locked01', { state })).toMatchObject({ error: 'mark_locked' });
    const fileMarks = [
      { id: 'o:7', locked: false },
      { id: 'o:8', locked: true },
    ];
    const fromFile = applied('remove o:7', { fileMarks });
    expect(PdfLiveChanges.removed(stateAfter(fromFile.update)).get('o:7')).toBe('mark');
    expect(refusedBy('remove o:7', { fileMarks, edits: false })).toMatchObject({
      error: 'level_too_low',
    });
    expect(refusedBy('remove o:8', { fileMarks })).toMatchObject({ error: 'mark_locked' });
    const threadOnly = applied('comment o:7 "x"', { fileMarks });
    expect(refusedBy('remove o:7', { state: [threadOnly.update!] })).toMatchObject({
      error: 'ref_not_found',
    });
  });

  it('fills a field with a value its type, options and format take', () => {
    const done = applied(
      [
        'fill name "Ada"',
        'fill agree on',
        'fill size large',
        'fill city "Delft"',
        'fill langs "en | nl"',
        'fill mood "calm"',
        'fill amount "42"',
      ].join('\n'),
    );
    const values = new Map(
      PdfLiveChanges.fieldValues(stateAfter(done.update)).map((v) => [v.field, v.value]),
    );
    expect(Object.fromEntries(values)).toEqual({
      name: 'Ada',
      agree: 'Yes',
      size: 'Large',
      city: 'Delft',
      langs: ['en', 'nl'],
      mood: 'calm',
      amount: '42',
    });
    expect(done.results[0]).toBe('filled "name"');
    expect(
      Object.fromEntries(
        PdfLiveChanges.fieldValues(stateAfter(applied('fill agree off').update)).map((v) => [
          v.field,
          v.value,
        ]),
      ),
    ).toEqual({ agree: 'Off' });
  });

  it('refuses a value a field does not take, by name', () => {
    expect(refusedBy('fill nobody "x"')).toMatchObject({ error: 'field_not_found' });
    expect(refusedBy('fill sig "Ada"')).toMatchObject({ error: 'signature_is_a_persons' });
    expect(refusedBy('fill locked "x"')).toMatchObject({ error: 'field_read_only' });
    const invalid = (line: string) => refusedBy(line).message;
    expect(invalid('fill name "Lovelace"')).toBe('name: it takes at most 5 characters');
    expect(invalid('fill agree maybe')).toBe('agree: it takes on, Yes, off');
    expect(invalid('fill size medium')).toBe('size: it takes Small, Large, off');
    expect(invalid('fill city "Paris"')).toBe('city: it takes one of Delft');
    expect(invalid('fill langs "en | fr"')).toBe('langs: "fr" is none of its options: en | nl');
    expect(invalid('fill amount "lots"')).toBe('amount: Enter a number.');
    expect(invalid('fill photo "x"')).toContain('a picture field takes a picture');
    expect(invalid('fill go "x"')).toBe('go: a button holds no value');
  });

  it('writes nothing for a changeset refused, and answers no update where nothing changed', () => {
    const refused = applyPdfChangeset(input('highlight "late fee"\nfill nobody "x"'));
    expect(refused).toMatchObject({ ok: false, line: 2, operation: 2 });
    const comment = applied('comment "late fee" "x"');
    const [mark] = PdfLiveChanges.marks(stateAfter(comment.update));
    const nothing = applied(`reopen ${mark!.id}`, { state: [comment.update!] });
    expect([nothing.update, nothing.results]).toEqual([null, [`already open ${mark!.id}`]]);
  });
});

describe('a changeset and a person together', () => {
  it('merges with a person’s change made meanwhile, and its revert leaves that change', () => {
    const base = PdfLiveChanges.load();
    PdfLiveChanges.setStored(base, STORED);
    const state = [PdfLiveChanges.encode(base)];
    const done = applied('comment "late fee" "Too high?"\nfill name "Ada"', { state });
    // A person highlights meanwhile, on their own copy.
    const person = PdfLiveChanges.load(state);
    MadeMarks.text(
      person,
      'highlight',
      { page: P2, stored: STORED },
      { text: 'Total', quads: [[72, 708, 102, 708, 72, 700, 102, 700]] },
      { author: 'Lin', authorKey: 'k-lin', now: 2, id: 'person01' },
      TEXT_MARK_LOOKS.highlight,
      'person',
    );
    const theirs = Y.encodeStateAsUpdate(person, Y.encodeStateVectorFromUpdate(state[0]!));
    const merged = [...state, done.update!, theirs];
    const after = PdfLiveChanges.load(merged);
    expect(
      PdfLiveChanges.marks(after)
        .map((m) => m.author)
        .sort(),
    ).toEqual(['Ada', 'Lin']);
    const [mark] = PdfLiveChanges.marks(after).filter((m) => m.author === 'Ada');
    const back = revertPdfChangeset(merged, done.step, done.threads, {
      key: 'k-agent',
      name: 'Ada',
      now: 3,
      newId: () => 'state001',
    });
    const reverted = PdfLiveChanges.load([...merged, back!]);
    expect(PdfLiveChanges.marks(reverted).map((m) => m.id)).toEqual(['person01']);
    expect(PdfLiveChanges.fieldValues(reverted)).toEqual([]);
    // Its thread is resolved, never deleted.
    expect(PdfThreads.one(reverted, mark!.id)).toMatchObject({ resolved: true });
  });
});
