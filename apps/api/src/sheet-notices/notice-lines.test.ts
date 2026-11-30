import { describe, expect, it } from 'vitest';
import { SHEET_NOTICE_LINES_MAX } from '@livedoc/sheets';
import { noticeLines, type WriterActivity } from './notice-lines';

// docs/specs/029-sheets/settings.md "Notification rules" (What each rule hears, The email): one line per writer in the
// order they first wrote, forms on their own lines, never the person's own, scoped to a tab-scoped link's sheet.

const SHEETS = new Map([
  ['s1', { title: 'Costs', tabId: 't1' }],
  ['s2', { title: 'Q3', tabId: 't2' }],
  ['s3', { title: 'Q4', tabId: 't3' }],
  ['s4', { title: 'Notes', tabId: 't4' }],
  ['s5', { title: 'Spare', tabId: 't5' }],
]);

const activity = (over: Partial<WriterActivity> & { key: string | null }): WriterActivity => ({
  name: null,
  first: 1,
  writes: 1,
  cells: new Map(),
  sheets: new Set(),
  workbook: false,
  ...over,
});

const ANN = activity({
  key: 'k-ann',
  name: 'Ann',
  first: 2,
  cells: new Map([
    ['s1', 12],
    ['s2', 3],
  ]),
});
const FORM = activity({
  key: 'form:abcd1234',
  name: 'Survey form',
  first: 3,
  writes: 3,
  cells: new Map([['s2', 9]]),
});
const ME = activity({ key: 'k-me', name: 'Webber', first: 1, cells: new Map([['s1', 1]]) });

const person = (over: Partial<Parameters<typeof noticeLines>[0]> = {}) => ({
  ownKeys: new Set(['k-me']),
  changes: true,
  form: false,
  scopeTabId: null,
  ...over,
});

describe('notice lines', () => {
  it('tells each writer but the person, in the order they first wrote, forms as their own', () => {
    expect(noticeLines(person(), [FORM, ME, ANN], SHEETS)).toEqual({
      lines: [
        {
          kind: 'change',
          name: 'Ann',
          cells: 15,
          sheets: ['Costs', 'Q3'],
          moreSheets: 0,
          workbook: false,
        },
        { kind: 'form', name: 'Survey form', responses: 3, sheets: ['Q3'], moreSheets: 0 },
      ],
      more: 0,
    });
  });

  it('tells only the forms to a person whose only rule is a form’s', () => {
    expect(noticeLines(person({ changes: false, form: true }), [ANN, FORM], SHEETS).lines).toEqual([
      { kind: 'form', name: 'Survey form', responses: 3, sheets: ['Q3'], moreSheets: 0 },
    ]);
  });

  it('names a writer the history names no one as Someone, and a sheet gone for good as deleted', () => {
    const lines = noticeLines(
      person(),
      [activity({ key: null, sheets: new Set(['gone']) })],
      SHEETS,
    ).lines;
    expect(lines).toEqual([
      { kind: 'change', name: 'Someone', cells: 0, sheets: [null], moreSheets: 0, workbook: false },
    ]);
  });

  it('names three sheets at most, the busiest first', () => {
    const busy = activity({
      key: 'k-bo',
      name: 'Bo',
      cells: new Map([
        ['s1', 1],
        ['s2', 5],
        ['s3', 2],
        ['s4', 9],
      ]),
      sheets: new Set(['s5']),
    });
    expect(noticeLines(person(), [busy], SHEETS).lines[0]).toMatchObject({
      cells: 17,
      sheets: ['Notes', 'Q3', 'Q4'],
      moreSheets: 2,
    });
  });

  it('tells the settings, which a tab-scoped link never hears', () => {
    const settings = activity({ key: 'k-bo', name: 'Bo', workbook: true });
    expect(noticeLines(person(), [settings], SHEETS).lines[0]).toMatchObject({ workbook: true });
    expect(noticeLines(person({ scopeTabId: 't1' }), [settings], SHEETS).lines).toEqual([]);
  });

  it('keeps a tab-scoped link to its tab’s sheet', () => {
    expect(
      noticeLines(person({ scopeTabId: 't2', form: true }), [ANN, FORM], SHEETS).lines,
    ).toEqual([
      { kind: 'change', name: 'Ann', cells: 3, sheets: ['Q3'], moreSheets: 0, workbook: false },
      { kind: 'form', name: 'Survey form', responses: 3, sheets: ['Q3'], moreSheets: 0 },
    ]);
  });

  it('tells nothing to a person who asked for nothing', () => {
    expect(noticeLines(person({ changes: false }), [ANN, FORM], SHEETS).lines).toEqual([]);
  });

  it('caps the lines, counting the rest', () => {
    const many = Array.from({ length: SHEET_NOTICE_LINES_MAX + 4 }, (_, i) =>
      activity({ key: `k-${i}`, name: `P${i}`, first: i, cells: new Map([['s1', 1]]) }),
    );
    const { lines, more } = noticeLines(person(), many, SHEETS);
    expect(lines).toHaveLength(SHEET_NOTICE_LINES_MAX);
    expect(more).toBe(4);
    expect(lines[0]).toMatchObject({ name: 'P0' });
  });
});
