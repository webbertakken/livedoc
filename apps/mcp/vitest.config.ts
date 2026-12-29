import { fileURLToPath } from 'node:url';
import { defineProject } from '@livedoc/vitest-config';

export default defineProject({
  resolve: {
    alias: {
      'cloudflare:workers': fileURLToPath(
        new URL('./src/test-cloudflare-workers.ts', import.meta.url),
      ),
    },
  },
});
