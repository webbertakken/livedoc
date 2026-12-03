import { defineProject } from '@livedoc/vitest-config';

// The reader and the mapping are pure (docs/specs/020-import-export/remarkable-import.md): every line and branch is
// covered.
export default defineProject({
  test: {
    coverage: {
      exclude: ['**/*.{test,spec}.*', '**/*.d.ts', 'src/testing/**'],
      thresholds: { lines: 100, branches: 100, functions: 100, statements: 100 },
    },
  },
});
