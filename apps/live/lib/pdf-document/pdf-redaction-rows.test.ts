// docs/specs/035-pdf-documents/redaction-and-protection.md "A redaction mark": the Redactions list, a row per redaction
// mark in page order and down each page, its page and the text it will remove quoted, or "An area".
import { describe, expect, it } from 'vitest';
import { Mark, PageName, RedactionLook, type Box, type PageInfo } from '@livedoc/pdf-documents';
import { QUOTE_SHOWN } from './pdf-comment-rows';
import { redactionRowLabel, redactionRows } from './pdf-redaction-rows';

const PAGES: PageInfo[] = [3, 5].map((object) => ({
  name: PageName.ofObject(object),
  width: 612,
  height: 792,
  rotation: 0,
  label: null,
}));

const redaction = (id: string, page: number, box: Box, text: string) =>
  Mark.redaction({
    id,
    page: PAGES[page]?.name ?? PageName.ofObject(99),
    quads: [Mark.quadOf(box)],
    text,
    colour: '#c0392b',
    opacity: 1,
    ...RedactionLook.first(),
    author: 'Ada',
    createdAt: 1,
  })!;

const byId = (...marks: Mark[]) => new Map(marks.map((mark) => [mark.id, mark]));

describe('redactionRows', () => {
  it('lists redaction marks by page, then from the top down, then from the left', () => {
    const rows = redactionRows(
      byId(
        redaction('late', 1, [72, 600, 200, 620], 'Lovelace'),
        redaction('low', 0, [72, 100, 200, 120], ''),
        redaction('right', 0, [300, 700, 400, 720], 'Byron'),
        redaction('left', 0, [72, 700, 200, 720], 'Ada'),
      ),
      PAGES,
    );
    expect(rows.map((row) => [row.id, row.page, row.index, row.text])).toEqual([
      ['left', 1, 0, 'Ada'],
      ['right', 1, 0, 'Byron'],
      ['low', 1, 0, ''],
      ['late', 2, 1, 'Lovelace'],
    ]);
  });

  it('leaves out other marks and marks on no page shown', () => {
    const highlight = Mark.highlight({
      id: 'h',
      page: PAGES[0]!.name,
      quads: [Mark.quadOf([0, 0, 10, 10])],
      text: 'x',
      colour: '#fdf1a9',
      opacity: 1,
      author: 'Ada',
      createdAt: 1,
    })!;
    expect(redactionRows(byId(highlight, redaction('gone', 7, [0, 0, 9, 9], 'x')), PAGES)).toEqual(
      [],
    );
  });

  it('quotes long text as a label does, and says an area where there is none', () => {
    const [long, area] = redactionRows(
      byId(
        redaction('long', 0, [0, 700, 9, 709], 'word '.repeat(30)),
        redaction('area', 0, [0, 100, 9, 109], ''),
      ),
      PAGES,
    );
    expect(long!.text).toHaveLength(QUOTE_SHOWN + 1);
    expect(redactionRowLabel(area!)).toBe('Page 1: An area');
    expect(redactionRowLabel({ ...area!, text: 'Ada' })).toBe('Page 1: ‘Ada’');
  });
});
