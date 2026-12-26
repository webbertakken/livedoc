import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// A document made while another is open is stored where offline-mode.md "What is made from a document" says, and the one
// that forgot to ask sent a guest's file to the server. So `apiCreateDocument`, which always sends, is named only by the
// modules below, each of which is told where its document goes; every other maker goes through `makeDocument`, whose
// location is an argument it cannot leave out. The same holds for a stamp's or signature's picture (`keep-stamp.ts`).
const LIVE = fileURLToPath(new URL('../..', import.meta.url));
const NOT_SOURCE = new Set(['node_modules', '.next', '.next-dev', 'out', 'e2e', 'coverage']);

const MAY_NAME: Record<string, Record<string, string>> = {
  apiCreateDocument: {
    'lib/api/documents.ts': 'defines it',
    'lib/new-document/make-document.ts': 'the one maker, told where',
    'lib/new-document/write-new-document.ts': 'a new document, told where',
    'lib/pdf-document/open-pdf-file.ts': 'a PDF, told where',
    'lib/board-scene-import.ts': 'a board imported, told where (`offline`)',
    'lib/duplicate-document.ts': 'a copy, kept in This Browser when its source is',
    'lib/offline/offline-sync.ts': 'Sync Document: the person’s own act of sending it',
    'lib/drive/livedoc-port.ts': 'the Drive mirror of an account’s documents',
  },
  apiCreateCustomStamp: {
    'lib/api/custom-stamps.ts': 'defines it',
    'lib/pdf-document/keep-stamp.ts': 'the one keeper, told where',
  },
};

const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (NOT_SOURCE.has(entry.name)) return [];
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return sources(full);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$|\.d\.ts$/.test(entry.name) ? [full] : [];
  });

// Its comments are prose: only code can send.
const codeOf = (path: string) =>
  readFileSync(path, 'utf8').replace(/\/\*[\s\S]*?\*\/|(^|\s)\/\/.*$/gm, '$1');

describe('what sends something made to the server', () => {
  const files = sources(LIVE).map((path) => [relative(LIVE, path), codeOf(path)] as const);

  it.each(Object.keys(MAY_NAME))(
    '%s is named only where the maker is told where it goes',
    (name) => {
      const naming = files.filter(([, code]) => new RegExp(`\\b${name}\\b`).test(code));
      expect(naming.map(([path]) => path).sort()).toEqual(Object.keys(MAY_NAME[name]!).sort());
    },
  );
});
