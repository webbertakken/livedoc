// Where a native document's file goes (docs/specs/027-repositories/native-files.md "What a link writes", "Names
// and paths"): its native tab, its path from its folders' names, its name and its extension, and the key two paths
// collide under on a case-insensitive disk. Pure.

import { posix } from 'node:path';

/**
 * The tab a native file holds: the recorded one while the document still holds it, else its first listed tab (in
 * scope, not a drawing tab: the caller's list).
 */
export function nativeTabOf<T extends { id: string }>(
  recorded: string | null,
  tabs: readonly T[],
): T | null {
  return tabs.find((t) => t.id === recorded) ?? tabs[0] ?? null;
}

/** The file's path, relative to the link's `dir`. */
export const nativePathOf = (folders: readonly string[], name: string, extension: string): string =>
  posix.join(...folders, `${name}${extension}`);

/** A path as a case-insensitive disk compares it, after Unicode NFC. */
export const pathKey = (path: string): string => path.normalize('NFC').toLowerCase();
