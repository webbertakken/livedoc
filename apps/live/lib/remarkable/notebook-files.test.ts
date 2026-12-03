import { describe, expect, it, vi } from 'vitest';
import { PACKAGE_MAX_BYTES } from '@livedoc/office-packages';
import { RM_REJECTION_COPY } from '@livedoc/remarkable';
import { fixture, rmdoc } from '@livedoc/remarkable/testing';
import { readNotebookFiles } from './notebook-files';

// docs/specs/020-import-export/remarkable-import.md "Where it lives" and "Errors": each picked file is read on its own;
// one that is refused is named beside the others, which still read.

const fileOf = (name: string, bytes: Uint8Array<ArrayBuffer>) => new File([bytes], name);

describe('readNotebookFiles', () => {
  it('reads every notebook picked, in pick order, under its document name', async () => {
    const read = await readNotebookFiles([
      fileOf('a.rmdoc', rmdoc({ pages: [{ id: 'p1', bytes: fixture('Normal_AB.rm') }] })),
      fileOf(
        'b.rmdoc',
        rmdoc({ id: 'other', metadata: { visibleName: 'Ideas', type: 'DocumentType' } }),
      ),
    ]);
    expect(read.failures).toEqual([]);
    expect(read.notebooks.map((n) => [n.fileName, n.notebook.name])).toEqual([
      ['a.rmdoc', 'Meeting notes'],
      ['b.rmdoc', 'Ideas'],
    ]);
  });

  it('names a file that holds no notebook, or cannot be read, with the copy of its rejection', async () => {
    const read = await readNotebookFiles([
      fileOf('photo.png', new Uint8Array([1, 2, 3])),
      fileOf('empty.zip', rmdoc({ id: 'x', metadata: { type: 'CollectionType' } })),
    ]);
    expect(read.notebooks).toEqual([]);
    expect(read.failures).toEqual([
      { title: 'photo.png', message: RM_REJECTION_COPY['zip-damaged'] },
      { title: 'empty.zip', message: RM_REJECTION_COPY['no-notebooks'] },
    ]);
  });

  it('refuses a file over the zip reader budget before reading its bytes (R22)', async () => {
    const big = fileOf('huge.rmdoc', new Uint8Array(1));
    Object.defineProperty(big, 'size', { value: PACKAGE_MAX_BYTES + 1 });
    const bytes = vi.spyOn(big, 'arrayBuffer');
    const read = await readNotebookFiles([big]);
    expect(bytes).not.toHaveBeenCalled();
    expect(read.failures).toEqual([
      { title: 'huge.rmdoc', message: RM_REJECTION_COPY['notebook-too-big'] },
    ]);
  });
});
