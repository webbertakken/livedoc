import { defineProject } from '@livedoc/vitest-config';

// The landing is pure (docs/specs/020-import-export/board-scene.md "Where it lives"): every module unit-tested in Node.
// The floor is what the package's own tests reach; it only rises.
export default defineProject({
  test: {
    coverage: {
      thresholds: { lines: 99.3, branches: 92.5, functions: 100, statements: 98.3 },
    },
  },
});
