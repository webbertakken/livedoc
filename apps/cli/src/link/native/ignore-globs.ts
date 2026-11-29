// `[mirror] ignore` (docs/specs/027-repositories/native-files.md "`ignore` globs"): paths relative to the link's
// `dir`, `/` between names; `*` matches within a name, `**` any number of directories, `?` one character, and a
// glob with no `/` matches a name at any depth. Every other character is itself.

const escaped = (text: string) => text.replace(/[.+^${}()|[\]\\]/g, '\\$&');

function sourceOf(glob: string): string {
  let out = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i]!;
    if (c === '*' && glob[i + 1] === '*') {
      const slash = glob[i + 2] === '/';
      // `**/` is any directories, none included; a trailing `**` is anything below.
      out += slash ? '(?:.*/)?' : '.*';
      i += slash ? 2 : 1;
    } else if (c === '*') out += '[^/]*';
    else if (c === '?') out += '[^/]';
    else out += escaped(c);
  }
  return out;
}

function regexOf(glob: string): RegExp {
  const anchored = glob.startsWith('/') || glob.startsWith('./');
  const body = glob.replace(/^\.?\//, '');
  const atAnyDepth = !anchored && !body.includes('/');
  return new RegExp(`^${atAnyDepth ? '(?:.*/)?' : ''}${sourceOf(body)}$`);
}

/** Whether a path relative to `dir` is one `ignore` leaves alone. */
export function ignoreMatcher(globs: readonly string[]): (path: string) => boolean {
  const regexes = globs.map(regexOf);
  return (path) => regexes.some((r) => r.test(path));
}
