import { describe, expect, it } from 'vitest';
import { parsePdfOps } from './parse';
import { PDF_CHANGESET_MAX_CHARS, PDF_CHANGESET_MAX_OPERATIONS } from './pdf-ops';

// agents.md "How a changeset is written": one operation a line, quoted text, `--page`, refs, and named refusals.

const ops = (text: string) => {
  const read = parsePdfOps(text);
  if (!read.ok) throw new Error(read.message);
  return read.ops.map((line) => line.op);
};

const refused = (text: string) => {
  const read = parsePdfOps(text);
  if (read.ok) throw new Error('read');
  return read;
};

describe('parsePdfOps', () => {
  it('reads the text marks, a page kept to where given', () => {
    expect(ops('highlight "late fee"\nunderline "Total" --page 2\nstrikethrough "draft"')).toEqual([
      { op: 'mark', kind: 'highlight', target: { text: 'late fee', page: null } },
      { op: 'mark', kind: 'underline', target: { text: 'Total', page: 2 } },
      { op: 'mark', kind: 'strikeout', target: { text: 'draft', page: null } },
    ]);
  });

  it('reads a note on text or at a place, and a comment on text or a ref', () => {
    expect(
      ops(
        [
          'note "Clause 4" "Check this" --page 3',
          'note page 1 72 90.5 "Here"',
          'comment "late fee" "Too high?"',
          'comment 3f9c "Agreed"',
        ].join('\n'),
      ),
    ).toEqual([
      {
        op: 'note',
        at: { kind: 'text', target: { text: 'Clause 4', page: 3 } },
        words: 'Check this',
      },
      { op: 'note', at: { kind: 'place', page: 1, x: 72, y: 90.5 }, words: 'Here' },
      {
        op: 'comment',
        on: { kind: 'text', target: { text: 'late fee', page: null } },
        words: 'Too high?',
      },
      { op: 'comment', on: { kind: 'ref', ref: '3f9c' }, words: 'Agreed' },
    ]);
  });

  it('reads thread states, removal and a fill, skipping blank lines and comments', () => {
    expect(
      ops(
        '# review\n\nresolve 3f9c\r\nreopen 3f9c\nremove ab12\nfill "applicant.name" "Ada"\nfill agree on',
      ),
    ).toEqual([
      { op: 'resolve', ref: '3f9c' },
      { op: 'reopen', ref: '3f9c' },
      { op: 'remove', ref: 'ab12' },
      { op: 'fill', field: 'applicant.name', value: 'Ada' },
      { op: 'fill', field: 'agree', value: 'on' },
    ]);
    expect(parsePdfOps('fill "name" ""')).toMatchObject({ ok: true });
  });

  it('names the line and what it wanted', () => {
    expect(refused('highlight "a"\nhighlight late')).toMatchObject({
      error: 'invalid_operation',
      line: 2,
      operation: 2,
      message: 'the text as a quoted text: highlight "<text>" [--page <n>]',
    });
    expect(refused('sign "here"').message).toBe(
      'an operation: highlight, underline, strikethrough, note, comment, resolve, reopen, fill, remove, replace-text, ' +
        'pages, bookmark, properties, allow-invalidating-signatures',
    );
    expect(refused('highlight "  "').message).toContain('the text, not empty');
    expect(refused('highlight "a" --page 0').message).toContain('a page number, from 1');
    expect(refused('highlight "a" --page 2 "b"').message).toContain('--page <n> at the line’s end');
    expect(refused('highlight "a" "b"').message).toContain('nothing after word 2');
    expect(refused('note page 1 x 3 "w"').message).toContain('x in points');
    expect(refused('comment "a"').message).toContain('the words as a quoted text');
    expect(refused('resolve "3f9c"').message).toContain('a ref: resolve <ref>');
    expect(refused('fill').message).toContain('the field’s name');
    expect(refused('fill "a"').message).toContain('the value');
    expect(refused('highlight "open').message).toContain('(a quoted text ends on its line');
    expect(refused('["highlight"]').message).toContain('not a JSON list');
  });

  it('holds a changeset to its limits', () => {
    expect(refused('# only a note').message).toBe('at least one operation');
    expect(refused('resolve a\n'.repeat(PDF_CHANGESET_MAX_OPERATIONS + 1)).message).toContain(
      `at most ${PDF_CHANGESET_MAX_OPERATIONS} operations`,
    );
    expect(refused('x'.repeat(PDF_CHANGESET_MAX_CHARS + 1)).message).toContain('characters');
  });
});

// agents.md "How a changeset is written": the Editing operations, pages by number, range or list.
describe('parsePdfOps, the Editing operations', () => {
  it('reads the page operations, a list of pages in order and once each', () => {
    expect(
      ops(
        'pages rotate 3-4,1 -90\npages move 2 after 5\npages delete 1,1-2\npages insert-blank before 1\n' +
          'pages insert-from d-7 after 2',
      ),
    ).toEqual([
      { op: 'pages-rotate', pages: { numbers: [1, 3, 4], written: '3-4,1' }, turn: 270 },
      { op: 'pages-move', pages: { numbers: [2], written: '2' }, side: 'after', at: 5 },
      { op: 'pages-delete', pages: { numbers: [1, 2], written: '1,1-2' } },
      { op: 'pages-insert-blank', side: 'before', at: 1 },
      { op: 'pages-insert-from', document: 'd-7', side: 'after', at: 2 },
    ]);
  });

  it('reads the bookmark operations, the properties and the signatures’ allowance', () => {
    expect(
      ops(
        [
          'bookmark add "Fees" page 2',
          'bookmark rename "Fees" "Charges"',
          'bookmark delete "Old"',
          'bookmark move "Fees" inside "Terms"',
          'properties title "Lease"',
          'properties keywords ""',
          'allow-invalidating-signatures',
        ].join('\n'),
      ),
    ).toEqual([
      { op: 'bookmark-add', title: 'Fees', page: 2 },
      { op: 'bookmark-rename', title: 'Fees', to: 'Charges' },
      { op: 'bookmark-delete', title: 'Old' },
      { op: 'bookmark-move', title: 'Fees', side: 'inside', other: 'Terms' },
      { op: 'properties', key: 'title', value: 'Lease' },
      { op: 'properties', key: 'keywords', value: '' },
      { op: 'allow-invalidating-signatures' },
    ]);
  });

  it('names what each wanted', () => {
    expect(refused('pages turn 1 90').message).toMatch(
      /^pages: rotate, move, delete, insert-blank, insert-from: /,
    );
    expect(refused('pages rotate 1 45').message).toMatch(/^a turn: 90, 180, 270, -90: /);
    expect(refused('pages delete 0').message).toMatch(/^pages from 1, each range rising: /);
    expect(refused('pages delete 4-2').message).toMatch(/^pages from 1, each range rising: /);
    expect(refused('pages delete 1-999999').message).toMatch(/^at most 100000 pages: /);
    expect(refused('pages delete two').message).toMatch(/^pages as 3, 3-7 or 1,3-4: /);
    expect(refused('pages move 1 above 2').message).toMatch(/^where: before, after: /);
    expect(refused('pages insert-from "d-7" after 2').message).toMatch(/^the document’s id: /);
    expect(refused('pages insert-from d-7 after 2 now').message).toMatch(/^nothing after word 5: /);
    expect(refused('bookmark add "Fees" at 2').message).toMatch(/^then: page: /);
    expect(refused('bookmark add Fees page 2').message).toMatch(
      /^the bookmark’s title as a quoted/,
    );
    expect(refused('properties colour "red"').message).toMatch(/^a property: title, author/);
    expect(refused('properties title red').message).toMatch(/^the value as a quoted text: /);
    expect(refused('allow-invalidating-signatures now').message).toMatch(/^nothing after word 1: /);
  });
});
