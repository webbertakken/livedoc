import { describe, expect, it } from 'vitest';
import { VerbRefusal } from '../define';
import { contextOf, fakeApi, library } from '../testing/fake-api';
import {
  folderCreate,
  folderLs,
  folderMove,
  folderRemarkable,
  folderRename,
  folderRm,
} from './folder';

// `folder ls` and `folder create` (docs/specs/015-api/cli.md "Commands"; CLI86, CLI87).

const folders = {
  '/folders': {
    folders: [
      {
        id: 'f0000001-games',
        name: 'Minigames',
        parentId: null,
        teamId: null,
        ownerId: 'u',
        createdAt: 100,
      },
      {
        id: 'f0000002-scrns',
        name: 'Screens',
        parentId: 'f0000001-games',
        teamId: null,
        ownerId: 'u',
        createdAt: 200,
      },
    ],
  },
};

describe('folder ls', () => {
  it('lists the folders as paths with their ids, depth first', async () => {
    const api = fakeApi({ ...library, ...folders });

    const output = await folderLs.run!(contextOf(api), {});

    expect(output).toEqual({
      folders: [
        {
          id: 'f0000001-games',
          path: 'Minigames',
          library: 'personal',
          name: 'Minigames',
          parentId: null,
          createdAt: 100,
          remarkableSync: false,
          remarkableSyncVia: null,
        },
        {
          id: 'f0000002-scrns',
          path: 'Minigames/Screens',
          library: 'personal',
          name: 'Screens',
          parentId: 'f0000001-games',
          createdAt: 200,
          remarkableSync: false,
          remarkableSyncVia: null,
        },
      ],
    });
    expect(folderLs.text!(output)).toEqual([
      'f0000001-games  "Minigames"          personal',
      'f0000002-scrns  "Minigames/Screens"  personal',
    ]);
    expect(folderLs.listKey).toBe('folders');
  });

  it('says how to make one when there are none', () => {
    expect(folderLs.text!({ folders: [] })).toEqual([
      'no folders yet: livedoc folder create <name>',
    ]);
  });
});

describe('folder create', () => {
  function recorder() {
    const bodies: Record<string, unknown>[] = [];
    const route = async (request: Request) => {
      const body = (await request.json()) as Record<string, unknown>;
      bodies.push(body);
      return Response.json({ folder: body }, { status: 201 });
    };
    return { bodies, route };
  }

  it('makes a folder at the top of My Documents and prints its id and path', async () => {
    const { bodies, route } = recorder();
    const api = fakeApi({ ...library, '/folders': route });

    const output = await folderCreate.run!(contextOf(api), { name: 'Minigames' });

    expect(bodies).toEqual([{ id: output.id, name: 'Minigames', parentId: null }]);
    expect(output.path).toBe('Minigames');
    expect(folderCreate.text!(output)).toEqual([`+ folder ${output.id} "Minigames"`]);
  });

  it('makes it inside the folder --in names, its path below it', async () => {
    const { bodies, route } = recorder();
    const api = fakeApi({
      ...library,
      '/folders': async (request: Request) =>
        request.method === 'GET' ? Response.json(folders['/folders']) : route(request),
    });

    const output = await folderCreate.run!(contextOf(api), { name: 'Levels', in: 'Screens' });

    expect(bodies[0]).toMatchObject({ name: 'Levels', parentId: 'f0000002-scrns' });
    expect(output.path).toBe('Minigames/Screens/Levels');
  });

  it('makes it in the team of the folder --in names', async () => {
    const { bodies, route } = recorder();
    const api = fakeApi({
      ...library,
      '/teams': { teams: [{ id: 't1', name: 'Studio' }] },
      '/teams/t1/library': {
        documents: [],
        folders: [
          { id: 'f0000003-studio', name: 'Art', parentId: null, teamId: 't1', ownerId: 'u' },
        ],
      },
      '/folders': async (request: Request) =>
        request.method === 'GET' ? Response.json({ folders: [] }) : route(request),
    });

    const output = await folderCreate.run!(contextOf(api), { name: 'Sketches', in: 'Art' });

    expect(bodies[0]).toMatchObject({
      name: 'Sketches',
      parentId: 'f0000003-studio',
      teamId: 't1',
    });
    expect(output.path).toBe('Art/Sketches');
  });

  it('refuses a --in it cannot find', async () => {
    const api = fakeApi({ ...library, ...folders });

    const err = await folderCreate.run!(contextOf(api), { name: 'X', in: 'Nowhere' }).catch(
      (e: unknown) => e,
    );

    expect(err).toBeInstanceOf(VerbRefusal);
  });
});

// docs/specs/015-api/cli.md CLI90: a folder renamed, moved and deleted through the folder routes.
describe('folder rename, move and rm', () => {
  function folderApi() {
    const sent: { method: string; path: string; body: unknown }[] = [];
    const one = async (request: Request) => {
      const path = new URL(request.url).pathname.replace(/^\/api/, '');
      const body = request.method === 'PUT' ? await request.json() : null;
      sent.push({ method: request.method, path, body });
      if (request.method === 'DELETE') return new Response(null, { status: 204 });
      const b = body as { name?: string; parentId?: string | null };
      if (b.parentId === 'f0000002-scrns' && path.endsWith('f0000001-games'))
        return Response.json({ error: 'cycle' }, { status: 409 });
      const was = folders['/folders'].folders.find((f) => path.endsWith(f.id))!;
      return Response.json({ folder: { ...was, ...b } });
    };
    const api = fakeApi({
      ...library,
      ...folders,
      '/folders/f0000001-games': one,
      '/folders/f0000002-scrns': one,
    });
    return { api, sent };
  }

  it('renames a folder, printing its new path', async () => {
    const { api, sent } = folderApi();
    const output = await folderRename.run!(contextOf(api), { folder: 'Screens', name: 'Levels' });
    expect(sent).toEqual([
      { method: 'PUT', path: '/folders/f0000002-scrns', body: { name: 'Levels' } },
    ]);
    expect(output).toEqual({
      id: 'f0000002-scrns',
      name: 'Levels',
      parentId: 'f0000001-games',
      path: 'Minigames/Levels',
    });
    expect(folderRename.text!(output)).toEqual(['~ folder f0000002-scrns "Minigames/Levels"']);
  });

  it('moves a folder to the top with root, and under another', async () => {
    const { api, sent } = folderApi();
    const top = await folderMove.run!(contextOf(api), { folder: 'Screens', to: 'root' });
    expect(sent.at(-1)).toEqual({
      method: 'PUT',
      path: '/folders/f0000002-scrns',
      body: { parentId: null },
    });
    expect(top).toMatchObject({ parentId: null, path: 'Screens' });
  });

  it('refuses a move into its own subtree as a conflict', async () => {
    const { api } = folderApi();
    const err = await folderMove.run!(contextOf(api), { folder: 'Minigames', to: 'Screens' }).catch(
      (e: unknown) => e,
    );
    expect(err).toMatchObject({ status: 409 });
  });

  it('moves a folder under another of its library', async () => {
    const { api, sent } = folderApi();
    const moved = await folderMove.run!(contextOf(api), {
      folder: 'Screens',
      to: 'f0000001-games',
    });
    expect(sent.at(-1)!.body).toEqual({ parentId: 'f0000001-games' });
    expect(moved.path).toBe('Minigames/Screens');
  });

  it('deletes a folder, saying where its contents went', async () => {
    const { api, sent } = folderApi();
    const output = await folderRm.run!(contextOf(api), { folder: 'Screens' });
    expect(sent).toEqual([{ method: 'DELETE', path: '/folders/f0000002-scrns', body: null }]);
    expect(output).toEqual({
      id: 'f0000002-scrns',
      parentId: 'f0000001-games',
      path: 'Minigames/Screens',
    });
    expect(folderRm.text!(output)).toEqual([
      '- folder f0000002-scrns "Minigames/Screens" · its contents moved up to "Minigames"',
    ]);
    const top = await folderRm.run!(contextOf(api), { folder: 'Minigames' });
    expect(folderRm.text!(top)).toEqual([
      '- folder f0000001-games "Minigames" · its contents moved up to the top',
    ]);
    expect(folderRm.json!(top)).toEqual({ id: 'f0000001-games', parentId: null });
  });

  it('refuses a folder it cannot find, and a name past the cap', async () => {
    const { api } = folderApi();
    await expect(folderRm.run!(contextOf(api), { folder: 'Nowhere' })).rejects.toBeInstanceOf(
      VerbRefusal,
    );
    expect(folderRename.input.safeParse({ folder: 'x', name: 'y'.repeat(501) }).success).toBe(
      false,
    );
  });
});

// CLI94, CLI96; remarkable-import.md "Folders that sync to the tablet": the setting, and how it reads through the tree.
describe('folder remarkable', () => {
  const tree = (over: Record<string, Record<string, unknown>> = {}) => ({
    folders: [
      {
        id: 'f0000001-games',
        name: 'Minigames',
        parentId: null,
        teamId: null,
        ownerId: 'u',
        createdAt: 100,
        ...over.games,
      },
      {
        id: 'f0000002-scrns',
        name: 'Screens',
        parentId: 'f0000001-games',
        teamId: null,
        ownerId: 'u',
        createdAt: 200,
        ...over.scrns,
      },
      {
        id: 'f0000003-notes',
        name: 'Notes',
        parentId: null,
        teamId: null,
        ownerId: 'u',
        createdAt: 300,
      },
    ],
  });

  function remarkableApi(over: Record<string, Record<string, unknown>> = {}) {
    const sent: { method: string; path: string; body: unknown }[] = [];
    const one = async (request: Request) => {
      const body = await request.json();
      sent.push({
        method: request.method,
        path: new URL(request.url).pathname.replace(/^\/api/, ''),
        body,
      });
      return Response.json({ folder: { ...(body as object) } });
    };
    const api = fakeApi({
      ...library,
      '/folders': tree(over),
      '/folders/f0000001-games': one,
      '/folders/f0000002-scrns': one,
      '/folders/f0000003-notes': one,
    });
    return { api, sent };
  }

  const teamApi = () =>
    fakeApi({
      ...library,
      '/teams': { teams: [{ id: 't1', name: 'Studio' }] },
      '/teams/t1/library': {
        documents: [],
        folders: [
          { id: 'f0000009-studio', name: 'Art', parentId: null, teamId: 't1', ownerId: 'u' },
        ],
      },
      '/folders': { folders: [] },
    });

  it('lists each folder’s own setting and the folder whose setting covers it', async () => {
    const { api } = remarkableApi({ games: { remarkableSync: true } });

    const { folders } = await folderLs.run!(contextOf(api), {});

    expect(folders.map((f) => [f.path, f.remarkableSync, f.remarkableSyncVia])).toEqual([
      ['Minigames', true, 'f0000001-games'],
      ['Minigames/Screens', false, 'f0000001-games'],
      ['Notes', false, null],
    ]);
  });

  it('sets the folder’s own setting on, and says so', async () => {
    const { api, sent } = remarkableApi();

    const output = await folderRemarkable.run!(contextOf(api), { folder: 'Minigames' });

    expect(sent).toEqual([
      { method: 'PUT', path: '/folders/f0000001-games', body: { remarkableSync: true } },
    ]);
    expect(output).toEqual({
      id: 'f0000001-games',
      path: 'Minigames',
      remarkableSync: true,
      remarkableSyncVia: 'f0000001-games',
      viaPath: 'Minigames',
    });
    expect(folderRemarkable.json!(output)).toEqual({
      id: 'f0000001-games',
      path: 'Minigames',
      remarkableSync: true,
      remarkableSyncVia: 'f0000001-games',
    });
    expect(folderRemarkable.text!(output)).toEqual([
      '~ folder f0000001-games "Minigames" syncs to reMarkable',
    ]);
  });

  it('sets it off with --off, and says so', async () => {
    const { api, sent } = remarkableApi({ games: { remarkableSync: true } });

    const output = await folderRemarkable.run!(contextOf(api), { folder: 'Minigames', off: true });

    expect(sent[0]?.body).toEqual({ remarkableSync: false });
    expect(output).toEqual({
      id: 'f0000001-games',
      path: 'Minigames',
      remarkableSync: false,
      remarkableSyncVia: null,
      viaPath: null,
    });
    expect(folderRemarkable.text!(output)).toEqual([
      '~ folder f0000001-games "Minigames" does not sync to reMarkable',
    ]);
  });

  it('says a folder set off still syncs through the folder above that is set on', async () => {
    const { api } = remarkableApi({
      games: { remarkableSync: true },
      scrns: { remarkableSync: true },
    });

    const output = await folderRemarkable.run!(contextOf(api), { folder: 'Screens', off: true });

    expect(output).toEqual({
      id: 'f0000002-scrns',
      path: 'Minigames/Screens',
      remarkableSync: false,
      remarkableSyncVia: 'f0000001-games',
      viaPath: 'Minigames',
    });
    expect(folderRemarkable.text!(output)).toEqual([
      '~ folder f0000002-scrns "Minigames/Screens" syncs to reMarkable through "Minigames"',
    ]);
  });

  it('refuses a team’s folder without asking the api, on or off', async () => {
    for (const off of [false, true]) {
      const api = teamApi();
      const err = await folderRemarkable.run!(contextOf(api), { folder: 'Art', off }).catch(
        (e: unknown) => e,
      );
      expect(err).toMatchObject({ status: 400, code: 'team-folder' });
      expect(api.calls.some((c) => c.startsWith('/folders/'))).toBe(false);
    }
  });

  it('is a write, naming the folder first', () => {
    expect(folderRemarkable.behaviour).toBe('write');
    expect(folderRemarkable.cli?.positionals).toEqual(['folder']);
  });
});
