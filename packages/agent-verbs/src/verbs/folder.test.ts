import { describe, expect, it } from 'vitest';
import { VerbRefusal } from '../define';
import { contextOf, fakeApi, library } from '../testing/fake-api';
import { folderCreate, folderLs, folderMove, folderRename, folderRm } from './folder';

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
        },
        {
          id: 'f0000002-scrns',
          path: 'Minigames/Screens',
          library: 'personal',
          name: 'Screens',
          parentId: 'f0000001-games',
          createdAt: 200,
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
