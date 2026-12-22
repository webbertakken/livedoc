// Fails the build when a PDF tab's first pages load more than their budget (docs/specs/035-pdf-documents/
// performance.md "Budgets", "The first pages"): what stands between a person and page one beside the engine is their
// code alone, and one import too many of the workspace's brings its whole weight back. Run after `next build` on `out/`.
//
// Each part is found by a mark its own code carries, in the chunk lists that what is there already can ask for: the
// bundler makes a part once per route, and only the document page's own is what a person waits for. What a part loads
// is its list less what is there: the page's own scripts, and for the workspace the first pages' too. A worker thread
// starts with nothing, so its list counts whole.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { referencedAssets } from '../../../scripts/first-load.mjs';

const KIB = 1024;
const CHUNKS = '_next/static/chunks';
const DOCUMENT_PAGE = 'document/placeholder.html';

export const PDF_PARTS = [
  { name: 'first pages', mark: 'data-pdf-first-pages', kib: 48 },
  { name: 'engine worker', mark: 'whole-engine-asked', kib: 200, worker: true },
  { name: 'workspace', mark: 'data-pdf-snapshot-said', kib: 840 },
];

const nameOf = (url) => url.slice(url.lastIndexOf('/') + 1);

/** What each part loads beyond what is there before it: its chunks, and their gzipped bytes. */
export function weighPdfParts(out, parts = PDF_PARTS) {
  const dir = join(out, CHUNKS);
  const sources = new Map(
    readdirSync(dir)
      .filter((file) => file.endsWith('.js'))
      .map((file) => [file, readFileSync(join(dir, file), 'utf8')]),
  );
  const page = readFileSync(join(out, DOCUMENT_PAGE), 'utf8');
  const there = new Set(referencedAssets(page).scripts.map(nameOf));
  const listsIn = (file) =>
    [...(sources.get(file) ?? '').matchAll(/\["static\/chunks\/[^\]]*\]/g)].map(([list]) =>
      JSON.parse(list).map(nameOf),
    );
  const bytesOf = (file) => gzipSync(sources.get(file), { level: 9 }).length;

  return parts.map(({ name, mark, kib, worker = false }) => {
    // Several places may load a part, each by a list of its own; the heaviest is what it can cost.
    const heaviest = [...there]
      .flatMap(listsIn)
      .filter((list) => list.some((file) => sources.get(file)?.includes(mark)))
      .map((list) => list.filter((file) => sources.has(file) && (worker || !there.has(file))))
      .map((chunks) => ({ chunks, bytes: chunks.reduce((sum, file) => sum + bytesOf(file), 0) }))
      .sort((a, b) => b.bytes - a.bytes)[0];
    if (!heaviest)
      throw new Error(
        `[pdf-first-pages] nothing the page has loads ${mark}: is it still the ${name}'s?`,
      );
    if (!worker) for (const file of heaviest.chunks) there.add(file);
    return { name, ...heaviest, budget: kib * KIB };
  });
}

const kib = (bytes) => `${(bytes / KIB).toFixed(1)} KiB`;

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const parts = weighPdfParts(resolve(process.argv[2] ?? 'out'));
  for (const { name, bytes, budget, chunks } of parts)
    console.log(
      `[pdf-first-pages] ${bytes > budget ? 'over' : 'ok'}: the ${name} ${kib(bytes)} gzipped of ${kib(budget)}, ${chunks.length} chunks`,
    );
  if (parts.some(({ bytes, budget }) => bytes > budget)) {
    console.error(
      '[pdf-first-pages] what grew: `pnpm exec next experimental-analyze -o`, then the chunk group of the part',
    );
    process.exit(1);
  }
}
