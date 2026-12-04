// The folders a pass makes (docs/specs/027-repositories/native-files.md "Adopting files", "Renames and moves"): the
// folder a file's directories name, below each missing name, made once a pass and shared by adopting and moving.

import type { VerbContext } from '@livedoc/agent-verbs';
import type { Folder } from '@livedoc/api-schema';

/** Where a document goes: the deepest folder that exists, and the names to make below it. */
export type Placement = { teamId: string | null; folderId: string };

// The folder below each name of `create`, made once a pass: `made` holds those made, by their parent's id and name.
export async function folderFor(
  ctx: VerbContext,
  made: Map<string, string>,
  placement: Placement,
  create: readonly string[],
): Promise<string> {
  const { teamId } = placement;
  let parent = placement.folderId;
  for (const name of create) {
    const key = `${parent}/${name}`;
    let id = made.get(key);
    if (id === undefined) {
      id = ctx.newId();
      await ctx.api.json<{ folder: Folder }>('/folders', {
        method: 'POST',
        body: JSON.stringify({ id, name, parentId: parent, ...(teamId ? { teamId } : {}) }),
      });
      ctx.log(`folder-made ${id}`);
      made.set(key, id);
    }
    parent = id;
  }
  return parent;
}
