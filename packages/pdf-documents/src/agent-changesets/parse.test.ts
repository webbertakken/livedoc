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
      'an operation: highlight, underline, strikethrough, note, comment, resolve, reopen, fill, remove',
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
