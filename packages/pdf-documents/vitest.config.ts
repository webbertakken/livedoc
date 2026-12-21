import { defineProject } from '@livedoc/vitest-config';

// A PDF document's live changes, marks and engine are shared by the editor, the api and the CLI
// (docs/specs/035-pdf-documents/pdf-document.md), so every rule is covered.
// A protected file's AES-256 revision 6 key derivation is pure JavaScript SHA and AES, run several times a test:
// about 0.1 s a test on an idle machine, 0.7 s under coverage, and up to 5.5 s in CI, where coverage runs
// while every other package's suite shares the cores; there the default 5 s timed out.
const PROTECTED_FILE_TEST_TIMEOUT_MS = 20_000;

export default defineProject({
  test: {
    testTimeout: PROTECTED_FILE_TEST_TIMEOUT_MS,
    coverage: {
      // The mark faces' files and slices are generated, one URL a face, each fetched only by a browser that uses it.
      exclude: [
        'src/testing/**',
        'src/validation/**',
        'vitest.*.ts',
        'src/mark-face-urls.ts',
        'src/mark-face-slices-*.ts',
      ],
      thresholds: { lines: 95, branches: 90, functions: 95, statements: 95 },
    },
  },
});
