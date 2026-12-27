// Seeds one guest with a library as heavy as a real one, for measuring the Explorer's drawn designs
// (docs/specs/016-platform/web-performance.md "Pictures in a list"): documents in folders whose snapshots have the
// size spread of docs.nu's (a median near 200 KB, one in ten over 1 MB). A list of small boards never shows what a
// picture costs. Prints the seed as JSON for explorer-library-measure.mjs. Usage, from apps/live:
// node --import ../../scripts/ts-source-hooks.mjs scripts/explorer-library-seed.mts <base-url> [count] > seed.json
import { buildReferenceBoard } from '../e2e/perf/reference-board.ts';

const base = process.argv[2] ?? 'http://localhost:4002';
const count = Number(process.argv[3] ?? 140);
const api = `${base}/api`;
const FOLDERS = 8;
/** Elements on a document's board, taken in turn: the shares behind the measured spread of snapshot sizes. */
const ELEMENTS = [
  4, 40, 900, 350, 1800, 120, 600, 350, 3500, 40, 900, 350, 1300, 120, 4, 600, 350, 2200, 40, 900,
];
const WORDS = ['Roadmap', 'Retro', 'Planning', 'Ideas', 'Sprint', 'Notes', 'Design', 'Review'];
/** Two in three are filed in a folder, as in the measured library. */
const FILED_OF_THREE = 2;
const HOUR = 3_600_000;

const guest = (await (await fetch(`${api}/guest-id`, { method: 'POST', body: '{}' })).json()) as {
  ownerId: string;
  ownerSig?: string;
};
const headers = {
  'X-Owner-Id': guest.ownerId,
  ...(guest.ownerSig ? { 'X-Owner-Sig': guest.ownerSig } : {}),
  Origin: base,
  'Content-Type': 'application/json',
};

async function post(path: string, body: unknown): Promise<void> {
  const res = await fetch(`${api}${path}`, { method: 'POST', headers, body: JSON.stringify(body) });
  if (!res.ok)
    throw new Error(`[library-seed] POST ${path} failed: ${res.status} ${await res.text()}`);
}

const folders = Array.from({ length: FOLDERS }, (_, i) => ({
  id: crypto.randomUUID(),
  name: `Folder ${i + 1}`,
}));
for (const folder of folders) await post('/folders', folder);

const now = Date.now();
const documents = Array.from({ length: count }, (_, i) => ({
  id: crypto.randomUUID(),
  name: `${WORDS[i % WORDS.length]} ${String(i + 1).padStart(3, '0')}`,
  folderId: i % 3 < FILED_OF_THREE ? folders[i % FOLDERS]!.id : null,
}));
for (const [i, document] of documents.entries())
  await post('/documents', {
    ...document,
    tabs: [
      {
        id: crypto.randomUUID(),
        name: 'Page',
        elements: buildReferenceBoard(i + 1, ELEMENTS[i % ELEMENTS.length]),
      },
    ],
    createdAt: now - i * 5 * HOUR - 1000,
    savedAt: now - i * 5 * HOUR,
    markUsed: i < 12,
  });

// Drawn once here, so a measured visit reads kept snapshots as a real one does.
const sizes: number[] = [];
for (const { id } of documents) {
  const res = await fetch(`${api}/documents/${id}/thumbnail?appearance=dark`, { headers });
  if (res.ok) sizes.push((await res.arrayBuffer()).byteLength);
}
sizes.sort((a, b) => a - b);
const at = (q: number) => Math.round((sizes[Math.floor((sizes.length - 1) * q)] ?? 0) / 1024);
console.error(
  `[library-seed] ${sizes.length} snapshots, KB: p25 ${at(0.25)} median ${at(0.5)} p75 ${at(0.75)} p90 ${at(0.9)} max ${at(1)}`,
);
console.log(JSON.stringify({ ...guest, folders, documents }));
