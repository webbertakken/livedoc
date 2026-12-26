// docs/specs/034-text-documents/live-editing-and-storage.md "What the room loads": the api never builds a document from
// a stored state whole, or a much rewritten one runs its room out of memory.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(import.meta.dirname, '..');

const sources = readdirSync(SRC, { recursive: true, encoding: 'utf8' }).filter(
  (file) => file.endsWith('.ts') && !file.endsWith('.test.ts') && !/(^|\/)test-/.test(file),
);

describe('the api’s loads of a text document', () => {
  it('drop the deleted content', () => {
    const whole = sources.filter((file) =>
      readFileSync(join(SRC, file), 'utf8').includes('TextDocumentState.load('),
    );

    expect(sources.length).toBeGreaterThan(100);
    expect(whole).toEqual([]);
  });
});
