// @vitest-environment jsdom
// docs/specs/035-pdf-documents/document-tools.md "Changing embedded files": several files chosen at once, each read
// only when sent; a chooser left chooses none.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { chooseFiles, chosenOf } from './chosen-file';

afterEach(() => vi.restoreAllMocks());

/** The chooser the next call opens, caught before it is clicked. */
function catchChooser(): Promise<HTMLInputElement> {
  return new Promise((resolve) => {
    vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function (
      this: HTMLInputElement,
    ) {
      resolve(this);
    });
  });
}

describe('chooseFiles', () => {
  it('answers every file chosen, several where asked', async () => {
    const caught = catchChooser();
    const chosen = chooseFiles(true);
    const input = await caught;
    expect(input.multiple).toBe(true);
    const files = [new File(['ab'], 'a.txt', { type: 'text/plain' }), new File(['c'], 'b.bin')];
    Object.defineProperty(input, 'files', { value: files });
    input.dispatchEvent(new Event('change'));
    expect((await chosen).map(({ name, type, size }) => [name, type, size])).toEqual([
      ['a.txt', 'text/plain', 2],
      ['b.bin', '', 1],
    ]);
  });

  it('answers none where the chooser is left', async () => {
    const caught = catchChooser();
    const chosen = chooseFiles();
    const input = await caught;
    expect(input.multiple).toBe(false);
    input.dispatchEvent(new Event('cancel'));
    expect(await chosen).toEqual([]);
  });
});

describe('chosenOf', () => {
  it('reads a file’s bytes only when asked', async () => {
    const file = new File(['hello'], 'h.txt');
    const read = vi.spyOn(file, 'arrayBuffer');
    const chosen = chosenOf(file);
    expect(read).not.toHaveBeenCalled();
    expect(new TextDecoder().decode(await chosen.bytes())).toBe('hello');
  });
});
