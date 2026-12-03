// The print run's code, loaded on first use and fetched with the parts while idle (lib/lazy-module.ts).
import { lazyModule } from '@/lib/lazy-module';

export const printRunCode = lazyModule('print-run', () => import('./print-run'));
