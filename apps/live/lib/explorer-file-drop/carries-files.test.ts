import { describe, expect, it } from 'vitest';
import { carriesFiles, filesTransfer } from './carries-files';

const drag = (types: string[] | null) =>
  ({ dataTransfer: types ? { types } : null }) as unknown as DragEvent;

describe('carriesFiles', () => {
  it('reads files from the drag types, and nothing from a drag of none', () => {
    expect(carriesFiles(drag(['Files']))).toBe(true);
    expect(carriesFiles(drag(['text/plain']))).toBe(false);
    expect(carriesFiles(drag(null))).toBe(false);
  });

  it('answers the drag data only when it carries files', () => {
    const files = drag(['Files']);
    expect(filesTransfer(files)).toBe(files.dataTransfer);
    expect(filesTransfer(drag(['text/plain']))).toBeNull();
  });

  // explorer-file-drop.md "Vocabulary": a document dragged by its picture carries the picture as a file too.
  it('never reads a drag that carries a LiveDoc document as a file drag', () => {
    const picture = drag(['text/uri-list', 'text/html', 'Files', 'application/x-livedoc-id']);
    expect(carriesFiles(picture)).toBe(false);
    expect(filesTransfer(picture)).toBeNull();
  });
});
