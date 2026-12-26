// signing.md "The signatures panel": the changes after a signature are read by comparing its signed version with the
// stored file: marks added, changed and removed by page, fields filled, more signatures, pages changed.
import { describe, expect, it } from 'vitest';
import type { FileMark } from './engine-contract';
import type { PageField } from './file-field';
import {
  LaterChanges,
  type ObjectChanges,
  type FileReading,
  type PageReadingForChanges,
} from './later-changes';
import { PageName } from './page-name';

const mark = (id: string, over: Partial<FileMark> = {}): FileMark =>
  ({
    id,
    subtype: 'square',
    rect: [10, 10, 50, 50],
    colour: '#ff0000',
    opacity: 1,
    words: '',
    state: null,
    modified: '',
    ...over,
  }) as FileMark;

const field = (name: string, over: Partial<PageField> = {}): PageField =>
  ({ name, type: 'text', value: '', on: null, ...over }) as PageField;

const page = (n: number, over: Partial<PageReadingForChanges> = {}): PageReadingForChanges => ({
  name: PageName.ofObject(n),
  width: 612,
  height: 792,
  rotation: 0,
  marks: [],
  fields: [],
  ...over,
});

const reading = (pages: PageReadingForChanges[], signatures = 1): FileReading => ({
  pages,
  signatures,
});

/** Objects that say nothing changed, but for `over`. */
const objects = (over: Partial<ObjectChanges> = {}): ObjectChanges => ({
  marksAdded: [],
  marksChanged: [],
  marksRemoved: [],
  fields: [],
  signatures: 0,
  drawn: [],
  pages: false,
  verification: false,
  other: false,
  ...over,
});

const changesOf = (earlier: FileReading, now: FileReading, over: Partial<ObjectChanges> = {}) =>
  LaterChanges.of(earlier, now, objects(over));

describe('the changes after a signature', () => {
  it('are none where the file reads the same', () => {
    const same = reading([
      page(3, { marks: [mark('a')], fields: [field('name', { value: 'Ada' })] }),
    ]);
    const changes = changesOf(same, same);
    expect(LaterChanges.isEmpty(changes)).toBe(true);
    expect(changes).toEqual({
      marksAdded: [],
      marksChanged: [],
      marksRemoved: [],
      fieldsFilled: 0,
      signatures: 0,
      pages: false,
      drawn: [],
      verification: false,
      other: false,
    });
  });

  it('list marks added, changed and removed by their page, a mark the same by its name', () => {
    const earlier = reading([page(3, { marks: [mark('a'), mark('b')] }), page(4)]);
    const now = reading([
      page(3, { marks: [mark('a', { colour: '#00ff00' }), mark('c')] }),
      page(4, { marks: [mark('d'), mark('e')] }),
    ]);
    expect(changesOf(earlier, now)).toMatchObject({
      marksAdded: [1, 2, 2],
      marksChanged: [1],
      marksRemoved: [1],
    });
  });

  it('call a mark changed by its kind, box, opacity, words, state or date, and nothing else', () => {
    const earlier = reading([page(3, { marks: [mark('a')] })]);
    const changed = (over: Partial<FileMark>) =>
      changesOf(earlier, reading([page(3, { marks: [mark('a', over)] })])).marksChanged;
    expect(changed({ subtype: 'circle' })).toEqual([1]);
    expect(changed({ rect: [10, 10, 60, 50] })).toEqual([1]);
    expect(changed({ opacity: 0.5 })).toEqual([1]);
    expect(changed({ words: 'Agreed' })).toEqual([1]);
    expect(changed({ state: { model: 'Review', state: 'Accepted' } })).toEqual([1]);
    expect(changed({ modified: 'D:20261121150000Z' })).toEqual([1]);
    expect(changed({ author: 'Someone else' })).toEqual([]);
  });

  it('count fields filled by name, once each, a signature field aside', () => {
    const earlier = reading([
      page(3, {
        fields: [
          field('name'),
          field('agree', { type: 'tick-box', on: false }),
          field('sign', { type: 'signature' }),
          field('kept', { value: 'same' }),
        ],
      }),
    ]);
    const now = reading([
      page(3, {
        fields: [
          field('name', { value: 'Ada' }),
          field('agree', { type: 'tick-box', on: true }),
          field('sign', { type: 'signature', value: 'x', signed: true }),
          field('kept', { value: 'same' }),
        ],
      }),
      page(4, { fields: [field('name', { value: 'Ada' })] }),
    ]);
    expect(changesOf(earlier, now).fieldsFilled).toBe(2);
  });

  it('count the signatures the stored file has more of', () => {
    expect(changesOf(reading([page(3)], 1), reading([page(3)], 3)).signatures).toBe(2);
    expect(changesOf(reading([page(3)], 2), reading([page(3)], 1)).signatures).toBe(0);
  });

  it('say pages changed where their count, or a page’s name, size or turn, differ', () => {
    const one = reading([page(3)]);
    expect(changesOf(one, reading([page(3), page(4)])).pages).toBe(true);
    expect(changesOf(one, reading([page(5)])).pages).toBe(true);
    expect(changesOf(one, reading([page(3, { width: 600 })])).pages).toBe(true);
    expect(changesOf(one, reading([page(3, { rotation: 90 })])).pages).toBe(true);
    expect(changesOf(one, reading([page(3)])).pages).toBe(false);
  });

  // signing.md "What came after a signature is said whole": what the objects say is joined to what is seen.
  it('join what the objects say to what is seen, a mark and a field listed once', () => {
    const earlier = reading([page(3, { marks: [mark('a')], fields: [field('name')] })]);
    const now = reading([
      page(3, { marks: [mark('a'), mark('b')], fields: [field('name', { value: 'Ada' })] }),
    ]);
    const changes = changesOf(earlier, now, {
      marksAdded: [{ id: 'b', page: 1 }],
      marksChanged: [{ id: 'a', page: 1 }],
      fields: ['name', 'total'],
      signatures: 1,
      drawn: [3, 1],
    });
    expect(changes).toMatchObject({
      marksAdded: [1],
      marksChanged: [1],
      marksRemoved: [],
      fieldsFilled: 2,
      signatures: 1,
      drawn: [1, 3],
    });
  });

  it('are verification information alone only where nothing else changed', () => {
    const same = reading([page(3)]);
    const verifies = (over: Partial<ObjectChanges>) =>
      LaterChanges.verifiesOnly(changesOf(same, same, over));
    expect(verifies({ verification: true })).toBe(true);
    expect(verifies({})).toBe(false);
    for (const over of [{ drawn: [1] }, { other: true }, { signatures: 1 }, { pages: true }])
      expect(verifies({ verification: true, ...over })).toBe(false);
  });

  it('are never none where a page draws something else, or anything else changed', () => {
    const same = reading([page(3)]);
    for (const over of [{ drawn: [1] }, { other: true }, { verification: true }, { pages: true }])
      expect(LaterChanges.isEmpty(changesOf(same, same, over))).toBe(false);
  });
});
