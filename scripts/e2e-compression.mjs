// The e2e stack compresses as Cloudflare does for docs.nu (docs/specs/003-system-architecture/e2e-smoke.md): the
// first encoding the request allows of zstd, Brotli and gzip, at Cloudflare's on-the-fly levels, so a throttled open
// carries the bytes a person's browser does.
import { readFileSync, statSync } from 'node:fs';
import { brotliCompressSync, constants, gzipSync, zstdCompressSync } from 'node:zlib';

// Cloudflare's preference, whatever order the browser lists them in.
const ENCODINGS = /** @type {const} */ (['zstd', 'br', 'gzip']);

// docs.nu's bytes for the same chunks matched these levels exactly (2026-12-03).
const CLOUDFLARE_ZSTD_LEVEL = 3;
const CLOUDFLARE_BROTLI_QUALITY = 4;
const CLOUDFLARE_GZIP_LEVEL = 6;

const COMPRESS = {
  zstd: (bytes) =>
    zstdCompressSync(bytes, {
      params: { [constants.ZSTD_c_compressionLevel]: CLOUDFLARE_ZSTD_LEVEL },
    }),
  br: (bytes) =>
    brotliCompressSync(bytes, {
      params: { [constants.BROTLI_PARAM_QUALITY]: CLOUDFLARE_BROTLI_QUALITY },
    }),
  gzip: (bytes) => gzipSync(bytes, { level: CLOUDFLARE_GZIP_LEVEL }),
};

const COMPRESSIBLE_TYPES = /^(text\/|application\/(json|wasm|javascript)|image\/(svg\+xml|x-icon))/;

/**
 * The encoding to send a response in, or null to send it as it is.
 * @param {string | undefined} acceptEncoding
 * @returns {'zstd' | 'br' | 'gzip' | null}
 */
export function pickEncoding(acceptEncoding) {
  const allowed = new Set();
  for (const part of (acceptEncoding ?? '').split(',')) {
    const [name, ...params] = part.split(';').map((s) => s.trim().toLowerCase());
    const q = params.find((p) => p.startsWith('q='));
    if (name && !(q && Number(q.slice(2)) === 0)) allowed.add(name);
  }
  return ENCODINGS.find((e) => allowed.has(e)) ?? null;
}

/**
 * Whether Cloudflare compresses a response of this content type.
 * @param {string} contentType
 * @returns {boolean}
 */
export function isCompressible(contentType) {
  return COMPRESSIBLE_TYPES.test(contentType);
}

/** @type {Map<string, Buffer>} */
const cache = new Map();

/**
 * A file's bytes in `encoding`, compressed once per version of the file.
 * @param {string} filePath
 * @param {'zstd' | 'br' | 'gzip'} encoding
 * @returns {Buffer}
 */
export function compressedFile(filePath, encoding) {
  const { size, mtimeMs } = statSync(filePath);
  const key = `${encoding}:${filePath}:${size}:${mtimeMs}`;
  let body = cache.get(key);
  if (!body) {
    body = COMPRESS[encoding](readFileSync(filePath));
    cache.set(key, body);
  }
  return body;
}
