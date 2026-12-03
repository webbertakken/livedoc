// What converting a text document between ODF and OOXML runs, and the dialog's words for what it would lose
// (docs/specs/034-text-documents/files-and-print.md "Converting"), as one module loaded on first use
// (performance.md "Loaded on first use"): never with the surface.
import { lazyModule } from '@/lib/lazy-module';

export const conversionCode = lazyModule('conversion', () => import('./conversion-code'));
