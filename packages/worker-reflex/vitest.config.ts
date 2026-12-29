import { defineProject } from '@livedoc/vitest-config';

// Small, and what it leaves out nobody would ever hear of: every line and branch is covered.
export default defineProject({
  test: {
    coverage: {
      thresholds: { lines: 100, branches: 100, functions: 100, statements: 100 },
    },
  },
});
