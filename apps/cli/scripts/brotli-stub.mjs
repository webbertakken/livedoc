// What the CLI's bundle holds in place of `brotli/decompress` (docs/specs/015-api/cli.md CLI54): Node decompresses
// Brotli itself, so the decoder and the dictionary a browser needs to read a PDF's WOFF2 faces stay out of the package.

import { brotliDecompressSync } from 'node:zlib';

/** The bytes `stream` stands for, never more than `size` of them. */
export const decompress = (stream, size) =>
  new Uint8Array(brotliDecompressSync(stream, { maxOutputLength: size }));
