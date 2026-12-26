// The folder verbs (docs/specs/015-api/cli.md "Commands": `folder ls|create|rename|move|rm|remarkable`; CLI86, CLI87,
// CLI89, CLI90, CLI94, CLI96): the person's folders as paths with their ids, a new folder, and one renamed, moved or
// deleted (its contents moved up), or set to sync to a reMarkable tablet. A workbench names a project's folder by these ids (`workbench open --workspace --folder <f>`); the
// reMarkable folder mirror keeps its tree by them (docs/specs/020-import-export/remarkable-import.md "What the folder
// mirror reads").

import { z } from 'zod';
import { remarkableSyncSource, type Folder } from '@livedoc/api-schema';
import { defineVerb, VerbRefusal, type VerbContext } from '../define';
import { readLibraries } from '../find-documents';
import { folderChoices, resolveFolderRef, ROOT_FOLDER } from '../folders';
import { columns, send } from './shared';

const folderRow = z.object({
  id: z.string(),
  path: z.string(),
  library: z.string(),
  name: z.string(),
  parentId: z.string().nullable(),
  createdAt: z.number(),
  remarkableSync: z.boolean(),
  remarkableSyncVia: z.string().nullable(),
});

// The longest a folder name may be: the api's own cap (MAX_NAME_LEN, apps/api/src/limits.ts), refused here first.
const FOLDER_NAME_MAX_LENGTH = 500;
const folderName = z.string().trim().min(1).max(FOLDER_NAME_MAX_LENGTH);

export const folderLs = defineVerb({
  id: 'folder.ls',
  summary: 'The folders, as paths with their ids',
  description:
    'Lists your folders as paths: Documents first, then each team you joined, depth first. Each line is the folder’s id, its path and its library; workbench open --workspace --folder and folder create --in take the id.',
  behaviour: 'read',
  input: z.object({}),
  output: z.object({ folders: z.array(folderRow) }),
  listKey: 'folders',
  run: async (ctx) => {
    const choices = folderChoices(await readLibraries(ctx.api));
    ctx.log(`folder ls ${choices.length} folders`);
    return {
      folders: choices.map(
        ({ id, path, library, name, parentId, createdAt, remarkableSync, remarkableSyncVia }) => ({
          id,
          path,
          library,
          name,
          parentId,
          createdAt,
          remarkableSync,
          remarkableSyncVia,
        }),
      ),
    };
  },
  text: ({ folders }) =>
    folders.length
      ? columns(folders.map((f) => [f.id, JSON.stringify(f.path), f.library]))
      : ['no folders yet: livedoc folder create <name>'],
  cli: {
    positionals: [],
    examples: ['livedoc folder ls', 'livedoc folder ls --json'],
    prints:
      '<id>  "<path>"  <library> per folder; --json [{ id, path, library, name, parentId, createdAt, remarkableSync, remarkableSyncVia }]',
  },
});

export const folderCreate = defineVerb({
  id: 'folder.create',
  summary: 'A new folder',
  description:
    'Makes a folder named <name> at the top of Documents, or inside the folder --in names (its id, id prefix or name); inside a team’s folder it is the team’s. Prints its id and path.',
  behaviour: 'write',
  input: z.object({
    name: folderName.describe('The new folder’s name'),
    in: z.string().optional().describe('A folder to make it in: its id, id prefix or name'),
  }),
  output: z.object({ id: z.string(), path: z.string() }),
  run: async (ctx, input) => {
    const parent =
      input.in === undefined
        ? null
        : resolveFolderRef(folderChoices(await readLibraries(ctx.api)), input.in, '--in');
    const id = crypto.randomUUID();
    await ctx.api.json<{ folder: Folder }>('/folders', {
      method: 'POST',
      body: JSON.stringify({
        id,
        name: input.name,
        parentId: parent?.id ?? null,
        ...(parent?.teamId ? { teamId: parent.teamId } : {}),
      }),
    });
    const path = parent ? `${parent.path}/${input.name}` : input.name;
    ctx.log(`folder create ${parent ? 'in a folder' : 'at the top'}`);
    return { id, path };
  },
  text: ({ id, path }) => [`+ folder ${id} ${JSON.stringify(path)}`],
  cli: {
    positionals: ['name'],
    examples: [
      'livedoc folder create "Minigames" --json',
      'livedoc folder create "Screens" --in Minigames',
    ],
    prints: '+ folder <id> "<path>"; --json { id, path }',
  },
});

const placed = z.object({
  id: z.string(),
  name: z.string(),
  parentId: z.string().nullable(),
  path: z.string(),
});

// The folder a reference names, among every folder the person may manage.
async function folderNamed(ctx: VerbContext, ref: string, flag: string) {
  const choices = folderChoices(await readLibraries(ctx.api));
  return { choices, folder: resolveFolderRef(choices, ref, flag) };
}

// A folder's path with its last part named anew.
const renamedPath = (path: string, name: string) =>
  [...path.split('/').slice(0, -1), name].join('/');

const placedText = ({ id, path }: { id: string; path: string }) => [
  `~ folder ${id} ${JSON.stringify(path)}`,
];

export const folderRename = defineVerb({
  id: 'folder.rename',
  summary: 'Rename a folder',
  description:
    'Renames the folder <folder> names (its id, id prefix or name) to <name>; its contents stay in it. Prints its id and new path.',
  behaviour: 'write',
  input: z.object({
    folder: z.string().describe('The folder: its id, id prefix or name'),
    name: folderName.describe('Its new name'),
  }),
  output: placed,
  run: async (ctx, input) => {
    const { folder } = await folderNamed(ctx, input.folder, '<folder>');
    await ctx.api.json<{ folder: Folder }>(`/folders/${folder.id}`, {
      method: 'PUT',
      body: JSON.stringify({ name: input.name }),
    });
    ctx.log('folder rename');
    return {
      id: folder.id,
      name: input.name,
      parentId: folder.parentId,
      path: renamedPath(folder.path, input.name),
    };
  },
  text: placedText,
  cli: {
    positionals: ['folder', 'name'],
    examples: ['livedoc folder rename Screens Levels', 'livedoc folder rename f0000002 -- -draft'],
    prints: '~ folder <id> "<path>"; --json { id, name, parentId, path }',
  },
});

export const folderMove = defineVerb({
  id: 'folder.move',
  summary: 'Move a folder under another, or to the top',
  description:
    'Moves the folder <folder> names into the folder --to names, in the same library, or to the top of it with --to root, its contents with it. A move into its own subtree is refused as a cycle. Prints its id and new path.',
  behaviour: 'write',
  input: z.object({
    folder: z.string().describe('The folder: its id, id prefix or name'),
    to: z.string().describe('The folder to move it into, or root for the top'),
  }),
  output: placed,
  run: async (ctx, input) => {
    const { choices, folder } = await folderNamed(ctx, input.folder, '<folder>');
    const parent = input.to === ROOT_FOLDER ? null : resolveFolderRef(choices, input.to, '--to');
    await ctx.api.json<{ folder: Folder }>(`/folders/${folder.id}`, {
      method: 'PUT',
      body: JSON.stringify({ parentId: parent?.id ?? null }),
    });
    ctx.log(`folder move ${parent ? 'into a folder' : 'to the top'}`);
    return {
      id: folder.id,
      name: folder.name,
      parentId: parent?.id ?? null,
      path: parent ? `${parent.path}/${folder.name}` : folder.name,
    };
  },
  text: placedText,
  cli: {
    positionals: ['folder'],
    examples: [
      'livedoc folder move Screens --to Minigames',
      'livedoc folder move Screens --to root',
    ],
    prints: '~ folder <id> "<path>"; --json { id, name, parentId, path }',
  },
});

export const folderRm = defineVerb({
  id: 'folder.rm',
  summary: 'Delete a folder; its contents move up',
  description:
    'Deletes the folder <folder> names. Its documents and subfolders are never deleted: they move up to its parent, or the top of its library. Needs a token made in Settings, not a browser sign-in. Prints its id and where its contents went.',
  behaviour: 'destructive',
  input: z.object({ folder: z.string().describe('The folder: its id, id prefix or name') }),
  output: z.object({ id: z.string(), parentId: z.string().nullable(), path: z.string() }),
  run: async (ctx, input) => {
    const { folder } = await folderNamed(ctx, input.folder, '<folder>');
    await send(ctx, `/folders/${folder.id}`, { method: 'DELETE' });
    ctx.log('folder rm');
    return { id: folder.id, parentId: folder.parentId, path: folder.path };
  },
  text: ({ id, parentId, path }) => {
    const up =
      parentId === null ? 'the top' : JSON.stringify(path.split('/').slice(0, -1).join('/'));
    return [`- folder ${id} ${JSON.stringify(path)} · its contents moved up to ${up}`];
  },
  json: ({ id, parentId }) => ({ id, parentId }),
  cli: {
    positionals: ['folder'],
    examples: ['livedoc folder rm Screens', 'livedoc folder rm f0000002 --json'],
    prints: '- folder <id> "<path>" · where its contents went; --json { id, parentId }',
  },
});

const remarkableOutput = z.object({
  id: z.string(),
  path: z.string(),
  remarkableSync: z.boolean(),
  remarkableSyncVia: z.string().nullable(),
  // The source's path, for the text; --json prints the four fields above.
  viaPath: z.string().nullable(),
});

export const folderRemarkable = defineVerb({
  id: 'folder.remarkable',
  summary: 'Set a folder to sync to a reMarkable tablet, or off',
  description:
    'Sets the folder <folder> names (its id, id prefix or name) to sync to a reMarkable tablet, or with --off not to. Every folder inside it is synced too; a folder inside one that is set cannot be set off alone. A team’s folder cannot be set. Prints its id, path and whether it syncs, and through which folder.',
  behaviour: 'write',
  input: z.object({
    folder: z.string().describe('The folder: its id, id prefix or name'),
    off: z.boolean().optional().describe('Set it not to sync, rather than to'),
  }),
  output: remarkableOutput,
  run: async (ctx, input) => {
    const { choices, folder } = await folderNamed(ctx, input.folder, '<folder>');
    if (folder.teamId !== null) {
      ctx.log('folder remarkable refused a team folder');
      throw new VerbRefusal({
        status: 400,
        code: 'team-folder',
        message: `"${folder.path}" is a team’s folder: only your own folders sync to a tablet`,
        hint: 'livedoc folder ls',
      });
    }
    const on = input.off !== true;
    await ctx.api.json<{ folder: Folder }>(`/folders/${folder.id}`, {
      method: 'PUT',
      body: JSON.stringify({ remarkableSync: on }),
    });
    const via = remarkableSyncSource(
      choices.map((c) => ({
        id: c.id,
        parentId: c.parentId,
        remarkableSync: c.id === folder.id ? on : c.remarkableSync,
      })),
      folder.id,
    );
    ctx.log(`folder remarkable ${on ? 'on' : 'off'}`);
    return {
      id: folder.id,
      path: folder.path,
      remarkableSync: on,
      remarkableSyncVia: via,
      viaPath: choices.find((c) => c.id === via)?.path ?? null,
    };
  },
  text: ({ id, path, remarkableSync, viaPath }) => {
    const head = `~ folder ${id} ${JSON.stringify(path)}`;
    if (remarkableSync) return [`${head} syncs to reMarkable`];
    return [
      viaPath === null
        ? `${head} does not sync to reMarkable`
        : `${head} syncs to reMarkable through ${JSON.stringify(viaPath)}`,
    ];
  },
  json: ({ id, path, remarkableSync, remarkableSyncVia }) => ({
    id,
    path,
    remarkableSync,
    remarkableSyncVia,
  }),
  cli: {
    positionals: ['folder'],
    examples: ['livedoc folder remarkable Minigames', 'livedoc folder remarkable Minigames --off'],
    prints:
      '~ folder <id> "<path>" syncs to reMarkable | does not sync to reMarkable | syncs to reMarkable through "<source>"; --json { id, path, remarkableSync, remarkableSyncVia }',
  },
});
