#!/usr/bin/env node
// Where a surface's core chunk sits in the chunk lists that load it, in a built export
// (docs/specs/034-text-documents/performance.md "Judging a change to the open"). The local stack serves HTTP/1.1, where
// a large chunk asked late in its list leaves its tail alone on the link, and Turbopack reorders a list when any module
// of its group changes: two local runs are compared only where this place matches.
//
//   node scripts/surface-chunk-order.mjs [--root=<checkout>] [--marker=data-text-document-surface]
//
// The core is the chunk whose code carries the marker; each list that names it is printed with its length and the
// core's place in it.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

const arg = (name, fallback) =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const root = resolve(arg('root', process.cwd()));
const marker = arg('marker', 'data-text-document-surface');
const dir = join(root, 'apps/live/out/_next/static/chunks');

const files = readdirSync(dir).filter((f) => f.endsWith('.js'));
const sources = new Map(files.map((f) => [f, readFileSync(join(dir, f), 'utf8')]));
const core = files.find((f) => sources.get(f).includes(marker));
if (!core) {
  console.error(`[surface-chunk-order] no chunk carries ${marker} in ${dir}`);
  process.exit(1);
}
const kib = (f) => Math.round(gzipSync(sources.get(f)).length / 1024);
console.log(`[surface-chunk-order] core ${core} ${kib(core)} KiB gzip`);

const lists = new Set();
for (const source of sources.values()) {
  for (const match of source.matchAll(/\["static\/chunks\/[^\]]*\]/g)) {
    if (match[0].includes(core)) lists.add(match[0]);
  }
}
for (const list of [...lists].sort()) {
  const chunks = JSON.parse(list).map((c) => c.replace('static/chunks/', ''));
  console.log(
    `  list of ${chunks.length}, first ${chunks[0]}: core at ${chunks.indexOf(core) + 1}`,
  );
}
