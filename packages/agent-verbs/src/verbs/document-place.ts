// Where documents are filed (docs/specs/015-api/cli.md "Commands": `document move`, `document where`; CLI91, CLI92):
// a document filed in a folder or at the top of My documents, and where each of up to 20 documents is and whether it
// is in the Trash. The reMarkable folder mirror makes a sent board's PDF follow its board by these
// (docs/specs/020-import-export/remarkable-import.md "What the folder mirror reads").

import { z } from 'zod';
import { ApiError } from '@livedoc/api-client';
import type { TrashedDocument } from '@livedoc/api-schema';
import { defineVerb, type VerbContext } from '../define';
import { readLibraries } from '../find-documents';
import { folderChoices, resolveFolderRef, ROOT_FOLDER } from '../folders';
import { documentOf, refOf, send } from './shared';

// The most documents one `document where` reads (CLI92): one request each.
export const WHERE_DOCUMENTS_MAX = 20;

const pathOf = (paths: Readonly<Record<string, string>>, folderId: string | null) =>
  folderId === null ? '/' : JSON.stringify(paths[folderId] ?? folderId);

export const documentMove = defineVerb({
  id: 'document.move',
  summary: 'File a document in a folder, or at the top',
  description:
    'Files the document <doc> names in the folder --to names (its id, id prefix or name), or at the top of My documents with --to root. A team document moved into a folder of My documents becomes yours. Prints where it is now.',
  behaviour: 'write',
  input: z.object({
    doc: z.string().describe('A document name, id prefix or link'),
    to: z.string().describe('The folder to file it in, or root for the top of My documents'),
  }),
  output: z.object({
    id: z.string(),
    folderId: z.string().nullable(),
    name: z.string(),
    path: z.string(),
  }),
  run: async (ctx, input) => {
    const document = await documentOf(ctx, input.doc);
    const choices = folderChoices(await readLibraries(ctx.api));
    const folder = input.to === ROOT_FOLDER ? null : resolveFolderRef(choices, input.to, '--to');
    await send(ctx, `/documents/${encodeURIComponent(document.id)}/folder`, {
      method: 'PUT',
      body: JSON.stringify({ folderId: folder?.id ?? null, teamId: folder?.teamId ?? null }),
    });
    ctx.log(`document move ${folder ? 'into a folder' : 'to the top'}`);
    return {
      id: document.id,
      folderId: folder?.id ?? null,
      name: document.name,
      path: folder?.path ?? '/',
    };
  },
  text: ({ id, name, path }) => [
    `~ document ${refOf(id)} ${JSON.stringify(name)} in ${path === '/' ? '/' : JSON.stringify(path)}`,
  ],
  json: ({ id, folderId }) => ({ id, folderId }),
  cli: {
    positionals: ['doc'],
    examples: [
      'livedoc document move "Shop" --to Minigames',
      'livedoc document move 3f9c --to root',
    ],
    prints: '~ document <ref> "<name>" in "<path>"; --json { id, folderId }',
  },
});

const placedRow = z.union([
  z.object({ id: z.string(), folderId: z.string().nullable(), trashed: z.boolean() }),
  z.object({ id: z.string(), error: z.literal('not_found') }),
]);
type Placed = z.infer<typeof placedRow>;

// A document's place, or not_found when the caller cannot read it or it is gone for good. The Trash list says where a
// trashed one was filed; one in a Trash the caller cannot list is not found either.
async function placeOf(
  ctx: VerbContext,
  id: string,
  trash: () => Promise<TrashedDocument[]>,
): Promise<Placed> {
  try {
    const { document } = await ctx.api.json<{ document: { folderId: string | null } }>(
      `/documents/${encodeURIComponent(id)}`,
    );
    return { id, folderId: document.folderId, trashed: false };
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    if (err.status === 410) {
      const binned = (await trash()).find((d) => d.id === id);
      if (binned) return { id, folderId: binned.folderId, trashed: true };
    }
    if (err.status === 403 || err.status === 404 || err.status === 410)
      return { id, error: 'not_found' };
    throw err;
  }
}

export const documentWhere = defineVerb({
  id: 'document.where',
  summary: 'Where documents are filed, and which are in the Trash',
  description: `For each document id given (up to ${WHERE_DOCUMENTS_MAX}), the folder it is filed in (none at the top of its library) and whether it is in the Trash, in the order given; one you cannot read, or gone for good, is not found.`,
  behaviour: 'read',
  input: z.object({
    docs: z
      .array(z.string().min(1))
      .min(1)
      .max(WHERE_DOCUMENTS_MAX)
      .describe('The documents\u2019 full ids'),
  }),
  // `paths`: each folder's path by its id, for the text; --json prints the documents alone.
  output: z.object({ documents: z.array(placedRow), paths: z.record(z.string(), z.string()) }),
  listKey: 'documents',
  run: async (ctx, input) => {
    let listed: Promise<TrashedDocument[]> | null = null;
    const trash = () =>
      (listed ??= ctx.api.json<{ trash: TrashedDocument[] }>('/trash').then((r) => r.trash));
    const documents: Placed[] = [];
    for (const id of input.docs) documents.push(await placeOf(ctx, id, trash));
    const choices = folderChoices(await readLibraries(ctx.api));
    ctx.log(`document where ${documents.length}`);
    return { documents, paths: Object.fromEntries(choices.map((c) => [c.id, c.path])) };
  },
  text: ({ documents, paths }) =>
    documents.map((d) =>
      'error' in d
        ? `${d.id}  not found`
        : `${d.id}  ${pathOf(paths, d.folderId)}${d.trashed ? '  trashed' : ''}`,
    ),
  json: ({ documents }) => ({ documents }),
  cli: {
    positionals: ['...docs'],
    examples: ['livedoc document where 3f9c0d1e-... --json', 'livedoc document where <id> <id>'],
    prints: '<id>  "<path>" | /  [trashed], or <id>  not found; --json { documents: [...] }',
  },
});
