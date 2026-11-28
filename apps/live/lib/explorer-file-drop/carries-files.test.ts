import { describe, expect, it } from 'vitest';
import { carriesFiles } from './carries-files';

const drag = (types: string[] | null) =>
  ({ dataTransfer: types ? { types } : null }) as unknown as DragEvent;

describe('carriesFiles', () => {
  it('reads files from the drag types, and nothing from a drag of none', () => {
    expect(carriesFiles(drag(['Files']))).toBe(true);
    expect(carriesFiles(drag(['text/plain']))).toBe(false);
    expect(carriesFiles(drag(null))).toBe(false);
  });
});
