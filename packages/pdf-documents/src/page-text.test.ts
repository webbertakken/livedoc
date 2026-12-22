import { describe, expect, it } from 'vitest';
import { PageText, UNREADABLE_TEXT } from './page-text';

// opening.md "What is read": Text. A reader hands characters over one code point at a time, each with its box; the
// surface reads text, where one character outside the basic plane is two units.
describe('PageText', () => {
  it('holds one box for every unit of its text', () => {
    const page = PageText.of([0x48, 0x69], [1, 2, 3, 4, 5, 6, 7, 8]);
    expect(page.text).toBe('Hi');
    expect(page.boxes).toEqual(new Float32Array([1, 2, 3, 4, 5, 6, 7, 8]));
    expect(page).toMatchObject({ unmapped: [], cut: false });
    expect(PageText.boxAt(page, 1)).toEqual({ left: 5, bottom: 6, right: 7, top: 8 });
    expect(PageText.boxAt(page, 2)).toBeNull();
  });

  it('gives both halves of a character outside the basic plane the same box', () => {
    const page = PageText.of([0x1f3e0, 0x61], [1, 2, 3, 4, 5, 6, 7, 8]);
    expect(page.text).toBe('\u{1F3E0}a');
    expect(page.boxes).toEqual(new Float32Array([1, 2, 3, 4, 1, 2, 3, 4, 5, 6, 7, 8]));
  });

  it('reads a code that is no character as the replacement character, and marks where a font mapped none', () => {
    const page = PageText.of([0x41, 0xd800, 0x110000, 0], new Array<number>(16).fill(0), {
      unmapped: [1, 2],
      cut: true,
    });
    expect(page.text).toBe('A\uFFFD\uFFFD\uFFFD');
    expect(page.unmapped).toEqual([1, 2]);
    expect(page.cut).toBe(true);
  });

  it('gives a character with no box an empty one, and drops a mark past the last character', () => {
    const page = PageText.of([0x41, 0x42], [1, 2, 3, 4], { unmapped: [0, 7] });
    expect(page.boxes).toEqual(new Float32Array([1, 2, 3, 4, 0, 0, 0, 0]));
    expect(page.unmapped).toEqual([0]);
    expect(PageText.boxAt(page, -1)).toBeNull();
    expect(PageText.boxAt(page, 0.5)).toBeNull();
  });

  // redaction-and-protection.md "A redaction mark": the text a redaction over an area will remove.
  it('reads the text whose characters’ middles lie in a box, a space between runs', () => {
    // "Ada Lovelace" on a line at y 700 to 712, each character 6 wide; a break; "Paris" below at y 680 to 692.
    const line = 'Ada Lovelace';
    const codes = [...line, '\n', ...'Paris'].map((c) => c.codePointAt(0)!);
    const boxes = [
      ...Array.from(line).flatMap((_, n) => [100 + n * 6, 700, 106 + n * 6, 712]),
      0,
      0,
      0,
      0,
      ...Array.from('Paris').flatMap((_, n) => [100 + n * 6, 680, 106 + n * 6, 692]),
    ];
    const page = PageText.of(codes, boxes);
    expect(PageText.within(page, [99, 699, 173, 713])).toBe('Ada Lovelace');
    expect(PageText.within(page, [118, 670, 173, 713])).toBe('Lovelace is');
    expect(PageText.within(page, [99, 670, 173, 713])).toBe('Ada Lovelace Paris');
    expect(PageText.within(page, [300, 300, 400, 400])).toBe('');
    expect(PageText.covers(page, { x: 103, y: 706 })).toBe(true);
    expect(PageText.covers(page, { x: 103, y: 695 })).toBe(false);
    expect(PageText.covers(page, { x: 0, y: 0 })).toBe(false);
  });

  // accessibility.md "The accessible tree": the file's tags reach its text through marked content.
  it('holds no marked content for an untagged file', () => {
    expect(PageText.of([0x41], [1, 2, 3, 4]).marked).toBeNull();
  });

  it('marks every unit with its character’s marked content, both halves of a wide one alike', () => {
    const page = PageText.of([0x41, 0x1f3e0, 0x42], new Array<number>(12).fill(0), {
      marked: [PageText.ARTIFACT, 3, PageText.UNMARKED],
    });
    expect(page.marked).toEqual(new Int32Array([-2, 3, 3, -1]));
  });

  it('points an unmapped character at its place in the text, past wider characters before it', () => {
    const page = PageText.of([0x1f3e0, 0x41], new Array<number>(8).fill(0), { unmapped: [1] });
    expect(page.unmapped).toEqual([2]);
  });

  // accessibility.md "The accessible tree": text whose font maps no characters is said once a run, never as garbage.
  describe('readAloud', () => {
    const codes = (text: string) => [...text].map((c) => c.codePointAt(0)!);
    const boxesOf = (n: number) => Array.from({ length: n * 4 }, (_, i) => Math.floor(i / 4) + 1);

    it('is the page itself where every character is mapped', () => {
      const page = PageText.of(codes('Plain'), boxesOf(5));
      expect(PageText.readAloud(page)).toBe(page);
    });

    it('says each run once, the space inside it included, apart from the words beside it', () => {
      // "Due XyZ q Friday": X, y, Z and q are guesses; the space between Z and q is inside the run.
      const page = PageText.of(codes('Due XyZ q Friday'), boxesOf(16), { unmapped: [4, 5, 6, 8] });
      const read = PageText.readAloud(page);
      expect(read.text).toBe(`Due ${UNREADABLE_TEXT} Friday`);
      expect(read.unmapped).toEqual([]);
      expect(read.boxes).toHaveLength(read.text.length * 4);
      // The words take the run's first box: the fifth character's.
      expect(PageText.boxAt(read, 4)).toEqual({ left: 5, bottom: 5, right: 5, top: 5 });
      expect(PageText.boxAt(read, read.text.length - 1)).toEqual({
        left: 16,
        bottom: 16,
        right: 16,
        top: 16,
      });
    });

    it('sets the words apart from letters it touches, and says two runs twice', () => {
      const page = PageText.of(codes('abXcdY'), boxesOf(6), { unmapped: [2, 5] });
      expect(PageText.readAloud(page).text).toBe(`ab ${UNREADABLE_TEXT} cd ${UNREADABLE_TEXT}`);
    });

    it('takes both halves of a guess outside the basic plane, and keeps the marked content', () => {
      const page = PageText.of([0x41, 0x1f3e0, 0x42], boxesOf(3), {
        unmapped: [1],
        marked: [7, 8, 9],
        cut: true,
      });
      const read = PageText.readAloud(page);
      expect(read.text).toBe(`A ${UNREADABLE_TEXT} B`);
      expect(read.cut).toBe(true);
      expect(read.marked![0]).toBe(7);
      expect(read.marked![2]).toBe(8);
      expect(read.marked!.at(-1)).toBe(9);
    });
  });
});
