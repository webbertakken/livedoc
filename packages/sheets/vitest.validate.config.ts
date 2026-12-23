import { defineConfig } from 'vitest/config';

// The validation of written files (src/validation/written-files.validate.ts): Java, Jing and LibreOffice, so it runs on
// its own, in CI's Office files job, never in the unit suite.
export default defineConfig({
  test: {
    globalSetup: ['@livedoc/vitest-config/run-folder'],
    include: ['src/validation/**/*.validate.ts'],
    testTimeout: 120_000,
    fileParallelism: false,
  },
});
