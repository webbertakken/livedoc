import { describe, expect, it } from 'vitest';
import type { VerbContext } from '@livedoc/agent-verbs';
import type { MirrorTree } from '../mirror-tree';
import type { AdoptCandidate } from './adopt-plan';
import type { MissingFile } from './move-plan';
import type { NativeAdapter } from './native-adapter';
import type { NativeBases } from './native-bases';
import { alikeScores } from './move-scores';

// docs/specs/027-repositories/native-files.md "Renames and moves", How alike: a missing file's base against each file
// of its kind that differs from it, by their text; no base or no text, no score.

const utf8 = (text: string) => new TextEncoder().encode(text);
// An adapter reading one paragraph per line; a file starting "!" does not read.
const adapter = {
  kind: 'text-document',
  extensions: ['.fodt'],
  textOf: async (bytes: Uint8Array) => {
    const text = new TextDecoder().decode(bytes);
    return text.startsWith('!') ? null : text.split('\n');
  },
} as unknown as NativeAdapter;

const missing = (id: string, hash: string): MissingFile =>
  ({
    doc: { documentId: id, adapter },
    record: { path: `${id}.fodt`, document: id, tab: 't', rev: 1, hash },
    rev: 1,
  }) as unknown as MissingFile;
const file = (path: string, hash = 'sha256:file'): AdoptCandidate => ({
  path,
  ignored: null,
  adapter: null,
  hash,
});

function scores(files: Record<string, string>, bases: Record<string, string>) {
  const read: string[] = [];
  const tree = {
    readBytes: async (path: string) => {
      read.push(path);
      return path in files ? utf8(files[path]!) : null;
    },
  } as unknown as MirrorTree;
  const found = {
    find: async ({ hash }: { hash: string }) =>
      hash in bases ? { bytes: utf8(bases[hash]!), source: 'kept' } : null,
  } as unknown as NativeBases;
  const ctx = { log: () => {} } as unknown as VerbContext;
  return {
    read,
    run: (m: MissingFile[], c: AdoptCandidate[]) =>
      alikeScores({ ctx, tree, bases: found, missing: m, candidates: c }),
  };
}

describe('alikeScores', () => {
  it('scores each file of the kind against each missing file’s base, reading each file once', async () => {
    const { run, read } = scores(
      { 'A.fodt': 'one\ntwo', 'B.fodt': 'three' },
      { 'sha256:d': 'one\ntwo', 'sha256:e': 'three' },
    );
    const result = await run(
      [missing('d', 'sha256:d'), missing('e', 'sha256:e')],
      [file('A.fodt'), file('B.fodt'), file('C.txt')],
    );
    expect(result.get('d')).toEqual(
      new Map([
        ['A.fodt', 1],
        ['B.fodt', 0],
      ]),
    );
    expect(result.get('e')).toEqual(
      new Map([
        ['A.fodt', 0],
        ['B.fodt', 1],
      ]),
    );
    expect(read).toEqual(['A.fodt', 'B.fodt']);
  });

  it('scores nothing without a base, for a file of the record’s bytes, or a file that does not read', async () => {
    const { run } = scores(
      { 'Same.fodt': 'x', 'Bad.fodt': '!no' },
      { 'sha256:d': 'x', 'sha256:e': '!no' },
    );
    expect(await run([missing('n', 'sha256:none')], [file('Same.fodt')])).toEqual(new Map());
    expect(await run([missing('e', 'sha256:e')], [file('Same.fodt')])).toEqual(new Map());
    const result = await run(
      [missing('d', 'sha256:d')],
      [file('Same.fodt', 'sha256:d'), file('Bad.fodt'), file('Gone.fodt')],
    );
    expect(result.get('d')).toEqual(new Map());
  });
});
