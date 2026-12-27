// A file written once more as the reader has it, each object once and nothing encrypted, so that what the reader will do
// with it can be counted (docs/specs/035-pdf-documents/performance.md "What a file asks for"). No page is loaded for it.
import type { Pdfium } from './reader-file';

/** The writer's word for leaving the encryption out (`FPDF_REMOVE_SECURITY`). */
const WITHOUT_ENCRYPTION = 3;

type Memory = {
  readonly HEAPU8: Uint8Array;
  readonly wasmExports: { malloc(size: number): number; free(pointer: number): void };
};

/** The file's open copy, or null where the reader makes none. */
export function openCopyOf(reader: Pdfium, bytes: Uint8Array): Uint8Array | null {
  const memory = reader.pdfium as unknown as Memory;
  const { wasmExports } = memory;
  const held = wasmExports.malloc(bytes.length);
  if (!held) return null;
  memory.HEAPU8.set(bytes, held);
  const file = reader.FPDF_LoadMemDocument(held, bytes.length, '');
  const writer = file ? reader.PDFiumExt_OpenFileWriter() : 0;
  try {
    if (!file || !reader.FPDF_SaveAsCopy(file, writer, WITHOUT_ENCRYPTION)) return null;
    const size = reader.PDFiumExt_GetFileWriterSize(writer);
    const copied = wasmExports.malloc(size);
    if (!copied) return null;
    reader.PDFiumExt_GetFileWriterData(writer, copied, size);
    const copy = memory.HEAPU8.slice(copied, copied + size);
    wasmExports.free(copied);
    return copy;
  } finally {
    if (writer) reader.PDFiumExt_CloseFileWriter(writer);
    if (file) reader.FPDF_CloseDocument(file);
    wasmExports.free(held);
  }
}
