import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { brotliDecompressSync, gunzipSync, zstdDecompressSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { compressedFile, isCompressible, pickEncoding } from '../../../scripts/e2e-compression.mjs';

// docs/specs/003-system-architecture/e2e-smoke.md: the e2e stack compresses as Cloudflare does for docs.nu, so a
// throttled open carries the bytes a person's browser does.

describe('pickEncoding', () => {
  it('prefers zstd, then Brotli, then gzip, whatever order the browser lists them in', () => {
    expect(pickEncoding('gzip, deflate, br, zstd')).toBe('zstd');
    expect(pickEncoding('gzip, br')).toBe('br');
    expect(pickEncoding('deflate, gzip')).toBe('gzip');
  });

  it('sends the file as it is when no encoding it knows is allowed', () => {
    expect(pickEncoding(undefined)).toBeNull();
    expect(pickEncoding('')).toBeNull();
    expect(pickEncoding('identity')).toBeNull();
    expect(pickEncoding('deflate')).toBeNull();
  });

  it('skips an encoding the browser refuses with q=0', () => {
    expect(pickEncoding('zstd;q=0, br;q=0.5, gzip')).toBe('br');
    expect(pickEncoding('zstd;q=0.0, br;q=0, gzip;q=1')).toBe('gzip');
  });

  it('reads the names in any case and with spaces', () => {
    expect(pickEncoding(' GZIP , Br ')).toBe('br');
  });
});

describe('isCompressible', () => {
  it('compresses text, code, data, SVG, WebAssembly and icons', () => {
    for (const type of [
      'text/html; charset=utf-8',
      'text/javascript; charset=utf-8',
      'text/css; charset=utf-8',
      'text/plain; charset=utf-8',
      'application/json; charset=utf-8',
      'image/svg+xml',
      'application/wasm',
      'image/x-icon',
    ]) {
      expect(isCompressible(type), type).toBe(true);
    }
  });

  it('sends fonts, images and other binaries as they are', () => {
    for (const type of ['font/woff2', 'image/png', 'application/octet-stream']) {
      expect(isCompressible(type), type).toBe(false);
    }
  });
});

describe('compressedFile', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'e2e-compression-'));
  const file = path.join(dir, 'chunk.js');
  const text = 'export const words = "the same words again and again";\n'.repeat(200);
  writeFileSync(file, text);

  it('compresses a file in each encoding, smaller and back to the same bytes', () => {
    const decode = { zstd: zstdDecompressSync, br: brotliDecompressSync, gzip: gunzipSync };
    for (const encoding of ['zstd', 'br', 'gzip'] as const) {
      const body = compressedFile(file, encoding);
      expect(body.length, encoding).toBeLessThan(text.length / 4);
      expect(decode[encoding](body).toString('utf8'), encoding).toBe(text);
    }
  });

  it('compresses a file once per encoding', () => {
    expect(compressedFile(file, 'br')).toBe(compressedFile(file, 'br'));
  });
});
