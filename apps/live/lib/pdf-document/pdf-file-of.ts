// A PDF LiveDoc wrote, handed to `openPdfFile` as a file (docs/specs/035-pdf-documents/pdf-document.md): kept apart
// from `open-pdf-file.ts` so a caller that loads that lazily stays light.
import { ownBuffer } from '@/lib/own-buffer';

/** The bytes as a file named `name`: the view's own bytes, its size and its contents alike. */
export function pdfFileOf(
  name: string,
  bytes: Uint8Array,
): Pick<File, 'name' | 'size' | 'arrayBuffer'> {
  return { name, size: bytes.byteLength, arrayBuffer: async () => ownBuffer(bytes) };
}
