// The mark faces the api serves (docs/specs/035-pdf-documents/files-print-and-sync.md "Repository sync", The mark
// faces): every face `MARK_FACE_HASHES` names, written as `<sha256>.woff2` into the worker's static assets
// (`.mark-faces/`, wrangler.toml `[assets]`), each read from the Fontsource package the editor ships it from and held
// to its hash. Run by wrangler before every build, deploy and dev start (`[build] command`); a file already written
// with the right bytes is left as it is, so a run that changes nothing writes nothing.
//   node --import ../../scripts/ts-source-hooks.mjs scripts/mark-faces.ts

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MARK_FACE_HASHES } from '@livedoc/pdf-documents/mark-face-hashes';

const api = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(api, '.mark-faces');
const fromPdf = createRequire(join(api, '../../packages/pdf-documents/package.json'));

const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

mkdirSync(out, { recursive: true });
const wanted = new Set<string>();
let written = 0;
for (const [file, key] of Object.entries(MARK_FACE_HASHES)) {
  const name = `${key}.woff2`;
  wanted.add(name);
  const target = join(out, name);
  if (existsSync(target) && sha256(readFileSync(target)) === key) continue;
  const bytes = readFileSync(fromPdf.resolve(`@fontsource/${file}`));
  // A face whose bytes are not the ones the table names would be served under a key that lies: the build stops.
  if (sha256(bytes) !== key)
    throw new Error(`[mark-faces] ${file} does not hash to its key ${key}`);
  writeFileSync(target, bytes);
  written += 1;
}
// A face the table no longer names is no longer served.
let removed = 0;
for (const name of readdirSync(out))
  if (!wanted.has(name)) {
    rmSync(join(out, name));
    removed += 1;
  }
console.info(`[mark-faces] ${wanted.size} faces, ${written} written, ${removed} removed`);
