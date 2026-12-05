// The reader as Node starts it (docs/specs/035-pdf-documents/files-print-and-sync.md "Repository sync"): its binary
// read from the `@embedpdf/pdfium` dependency installed beside the code, the version the editor pins, never bundled.
// Started once, and only by a bake that holds an edited text box (editing-text.md "In the file").
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { startReader } from './reader';
import type { PdfiumLoad } from './text-rewrite';

let loading: ReturnType<PdfiumLoad> | null = null;

export const nodePdfium: PdfiumLoad = () => {
  loading ??= readFile(createRequire(import.meta.url).resolve('@embedpdf/pdfium/pdfium.wasm')).then(
    (binary) => startReader(binary),
  );
  // A load that failed is tried again by the next bake, never held as the answer.
  loading.catch(() => (loading = null));
  return loading;
};
