import { beforeEach } from 'vitest';
import { prefetchParts } from '@/lib/lazy-part-registry';

// Every part loaded on first use (lib/lazy-part.tsx) is fetched before each test, so a test that opens a dialog finds
// it drawn at once, as a person does once the parts have been fetched while idle. How a part loads, prefetches and
// fails is lazy-part.test.tsx's to test. The registry imports nothing, so no module a test mocks is brought in here.
beforeEach(async () => {
  await prefetchParts();
});
