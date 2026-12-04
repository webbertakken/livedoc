// `link hooks install|uninstall` (docs/specs/027-repositories/repository-link.md "The hooks", `link hooks install`, in
// detail): the guarded pre-commit and pre-merge-commit lines, appended to `.husky/<hook>` when the work tree has
// `.husky/`, else to git's own hooks directory; never to `lefthook.yml`, whose line is printed instead; the records'
// merge driver registered in the clone, and named in `.gitattributes` beside each link file. Uninstall removes exactly
// those. Each change one line: `+` added, `=` already there, `-` removed.

import { posix } from 'node:path';
import type { CliIo } from '../io';
import { CliError } from '../output/cli-error';
import { EXIT } from '../output/exit-codes';
import { linksBelow } from '../link/find-links';
import { gitConfig, gitHooksDir, gitTopLevel } from '../link/git';

/** The hooks a link installs (the pre-push hook waits until it is built). */
export const HOOKS = ['pre-commit', 'pre-merge-commit'] as const;

/** The guarded hook line: a clone without the CLI commits as before. */
export const HOOK_LINE = 'if command -v livedoc >/dev/null 2>&1; then livedoc sync --hook; fi';

/** The records the merge driver merges, in `.gitattributes` beside a link file. */
export const RECORDS_ATTRIBUTE = '.livedoc/**/*.json merge=livedoc';

const DRIVER = { name: 'livedoc sync records', driver: 'livedoc link merge-driver %O %A %B %P' };

const linesOf = (text: string | null) => (text === null ? [] : text.split('\n'));

// Appends `line` to the file unless a line of it already is; true when it was added.
async function appendLine(io: CliIo, path: string, line: string, header: string | null) {
  const text = await io.files.read(path);
  if (linesOf(text).includes(line)) return false;
  const start = text === null ? (header === null ? '' : `${header}\n`) : text;
  const glue = start === '' || start.endsWith('\n') ? '' : '\n';
  await io.files.write(path, `${start}${glue}${line}\n`);
  return true;
}

// Removes every line equal to `line`; true when one was there.
async function removeLine(io: CliIo, path: string, line: string) {
  const text = await io.files.read(path);
  if (!linesOf(text).includes(line)) return false;
  await io.files.write(
    path,
    linesOf(text)
      .filter((l) => l !== line)
      .join('\n'),
  );
  return true;
}

export async function linkHooks(
  io: CliIo,
  action: 'install' | 'uninstall',
): Promise<{ lines: string[]; exit: number }> {
  const top = await gitTopLevel(io, io.cwd);
  if (top === null)
    throw new CliError({
      exit: EXIT.rejected,
      code: 'not_git',
      message: "Not in a git work tree: the hooks are git's",
    });
  const links = await linksBelow(io, io.cwd);
  const rel = (abs: string) => posix.relative(io.cwd, abs);
  const lines: string[] = [];
  const say = (sign: '+' | '=' | '-', path: string, what: string) =>
    lines.push(`${sign} ${path}: ${what}`);
  const install = action === 'install';

  // The hook lines.
  const husky = posix.join(top, '.husky');
  const hooksDir = (await io.files.list(husky)) ? husky : await gitHooksDir(io, top);
  for (const hook of HOOKS) {
    const path = posix.join(hooksDir!, hook);
    if (install) {
      const added = await appendLine(io, path, HOOK_LINE, '#!/bin/sh');
      await io.files.chmod(path, 0o755);
      say(added ? '+' : '=', rel(path), 'livedoc sync --hook');
    } else if (await removeLine(io, path, HOOK_LINE)) say('-', rel(path), 'livedoc sync --hook');
  }
  if (install && (await io.files.read(posix.join(top, 'lefthook.yml'))) !== null)
    lines.push(`? lefthook.yml: add under pre-commit commands: run: ${HOOK_LINE}`);

  // The merge driver, in this clone.
  const registered = (await gitConfig(io, top, 'merge.livedoc.driver')) === DRIVER.driver;
  if (install) {
    if (!registered) {
      await gitConfig(io, top, 'merge.livedoc.name', DRIVER.name);
      await gitConfig(io, top, 'merge.livedoc.driver', DRIVER.driver);
    }
    say(registered ? '=' : '+', '.git/config', 'merge driver livedoc');
  } else if (registered) {
    await gitConfig(io, top, 'merge.livedoc.name', null);
    await gitConfig(io, top, 'merge.livedoc.driver', null);
    say('-', '.git/config', 'merge driver livedoc');
  }

  // The records' attribute beside each link file.
  for (const link of links) {
    const path = posix.join(link.root, '.gitattributes');
    if (install)
      say(
        (await appendLine(io, path, RECORDS_ATTRIBUTE, null)) ? '+' : '=',
        rel(path),
        RECORDS_ATTRIBUTE,
      );
    else if (await removeLine(io, path, RECORDS_ATTRIBUTE)) say('-', rel(path), RECORDS_ATTRIBUTE);
  }
  return { lines: lines.length === 0 ? ['nothing to remove'] : lines, exit: EXIT.done };
}
