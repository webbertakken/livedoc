// Field readers for the /api/folders bodies (docs/specs/013-workspace/folders.md "API"). A body is
// untrusted JSON, so a name that is null, a number or an object is a 400 here rather than a 500 from
// the NOT NULL column or a number stored as a name.

import { MAX_NAME_LEN } from '../limits';
import { badRequest, json } from '../responses';

export const REMARKABLE_SYNC_INVALID = 'invalid_remarkable_sync';
export const REMARKABLE_SYNC_TEAM_FOLDER = 'remarkable_sync_team_folder';

// undefined = the field was absent (leave the name alone); a string = the validated name.
export function readFolderName(value: unknown): string | undefined | Response {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.length === 0) return badRequest('invalid name');
  if (value.length > MAX_NAME_LEN) return badRequest('name too long');
  return value;
}

// undefined = absent (leave the parent alone), null = the space's root, a string = a folder id.
export function readParentId(value: unknown): string | null | undefined | Response {
  if (value === undefined || value === null) return value;
  if (typeof value !== 'string' || value.length === 0) return badRequest('invalid parentId');
  return value;
}

// undefined = absent (leave the setting alone), a boolean = the folder's own setting to sync to a reMarkable
// tablet (docs/specs/020-import-export/remarkable-import.md "Folders that sync to the tablet"); anything else,
// null included, is refused.
export function readRemarkableSync(value: unknown): boolean | undefined | Response {
  if (value === undefined || typeof value === 'boolean') return value;
  return json({ error: REMARKABLE_SYNC_INVALID }, { status: 400 });
}
