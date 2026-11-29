// Writes stay inside a link's directories (docs/specs/027-repositories/repository-link.md "Security and trust"):
// the nearest existing directory above a path resolves inside the base directory's real path. A scan never follows
// a link, but a write, move or removal through a directory that is a symbolic link (`screens -> /elsewhere`,
// committed to a cloned repository) would.

import { posix } from 'node:path';
import type { CliIo } from '../io';
import { CliError } from '../output/cli-error';
import { EXIT } from '../output/exit-codes';

/** A guard for absolute paths under `base`: resolves when the path stays inside it, throws `invalid_dir` when not. */
export function insideGuard(io: CliIo, base: string): (abs: string) => Promise<void> {
  let baseReal: Promise<string | null> | null = null;
  const inside = async (abs: string) => {
    let at = posix.dirname(abs);
    for (; at.startsWith(`${base}/`); at = posix.dirname(at)) {
      const real = await io.files.realpath(at);
      if (real === null) continue;
      // The nearest existing directory inside the base: still inside it once links resolve.
      baseReal ??= io.files.realpath(base);
      const root = (await baseReal) ?? base;
      return real === root || real.startsWith(`${root}/`);
    }
    // Nothing exists between the path and the base, which is itself checked (E18). A path that never was below it
    // (`../elsewhere`) is outside.
    return at === base;
  };
  return async (abs) => {
    if (await inside(abs)) return;
    throw new CliError({
      exit: EXIT.rejected,
      code: 'invalid_dir',
      message: `${abs}: reaches outside ${base}, through a symbolic link or a path that leaves it; nothing was written there`,
    });
  };
}
