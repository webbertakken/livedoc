import { describe, expect, it } from 'vitest';
import type { TextBox } from '@livedoc/pdf-documents';
import { takenBoxesOf } from './pdf-text-box-taken';

// editing-text.md "Together": the boxes of a page others type in, found by their names on the page.
describe('takenBoxesOf', () => {
  const stored = { fragments: [3] } as unknown as TextBox;
  const added = { fragments: [], added: { name: 'n:7c' } } as unknown as TextBox;
  const ada = { id: 'ada', name: 'Ada', color: '#2563eb' };

  it('finds each box held by its name on the page, a box of the file and an added one', () => {
    const taken = takenBoxesOf(
      [
        { ...ada, box: 'o:3' },
        { id: 'bo', name: 'Bo', color: '#16a34a', box: 'n:7c' },
      ],
      [stored, added],
    );
    expect([...taken]).toEqual([
      ['3', ada],
      ['n:7c', { id: 'bo', name: 'Bo', color: '#16a34a' }],
    ]);
  });

  it('places nobody for a name the page’s boxes lack, or nobody typing', () => {
    expect(takenBoxesOf([{ ...ada, box: 'o:99' }], [stored]).size).toBe(0);
    expect(takenBoxesOf([], [stored])).toBe(takenBoxesOf([{ ...ada, box: 'o:99' }], [stored]));
  });

  it('gives a box two people hold to the first of them', () => {
    const taken = takenBoxesOf(
      [
        { ...ada, box: 'o:3' },
        { id: 'bo', name: 'Bo', color: '#16a34a', box: 'o:3' },
      ],
      [stored],
    );
    expect(taken.get('3')?.id).toBe('ada');
  });
});
