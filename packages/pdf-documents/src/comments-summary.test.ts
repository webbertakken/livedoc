import { describe, expect, it } from 'vitest';
import { CommentsSummary } from './comments-summary';

const summary: CommentsSummary = {
  title: 'Comments on Q3 report',
  count: '2 comment threads',
  sections: [
    {
      heading: 'Page 1',
      threads: [
        {
          head: "Highlight on 'quarterly results'",
          state: 'Open',
          comments: [
            { byline: 'Kim · 12 Nov 2026, 14:02', words: 'Check this.\nAnd that.' },
            { byline: 'Lee', words: 'Done' },
          ],
        },
      ],
    },
    {
      heading: 'On deleted content',
      threads: [{ head: 'Square', state: 'Resolved', comments: [{ byline: 'Bo', words: '' }] }],
    },
  ],
};

// comments.md "Summary": the `.txt`, headings on their own lines, a blank line between threads, words indented by four.
describe('CommentsSummary.text', () => {
  it('writes the threads by page, each comment under its byline, its words indented line for line', () => {
    expect(CommentsSummary.text(summary)).toBe(
      [
        'Comments on Q3 report',
        '2 comment threads',
        '',
        'Page 1',
        '',
        "Highlight on 'quarterly results' · Open",
        'Kim · 12 Nov 2026, 14:02',
        '    Check this.',
        '    And that.',
        'Lee',
        '    Done',
        '',
        'On deleted content',
        '',
        'Square · Resolved',
        'Bo',
        '',
      ].join('\n'),
    );
  });

  it('counts the threads it holds', () => {
    expect(CommentsSummary.threads(summary)).toBe(2);
    expect(CommentsSummary.threads({ ...summary, sections: [] })).toBe(0);
  });

  it('writes Windows line ends in words as the one line end', () => {
    const one: CommentsSummary = {
      ...summary,
      sections: [
        {
          heading: 'Page 2',
          threads: [{ head: 'Note', state: 'Open', comments: [{ byline: 'A', words: 'x\r\ny' }] }],
        },
      ],
    };
    expect(CommentsSummary.text(one)).toContain('    x\n    y\n');
  });
});
