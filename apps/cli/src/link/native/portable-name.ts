// A portable file name (docs/specs/027-repositories/native-files.md "Names and paths"): none of `/ \ : * ? " < > |`,
// no control character, not ending in a space or a dot, not a name Windows reserves. Pure.

export type NameProblem =
  | { kind: 'character'; character: string }
  | { kind: 'ending'; character: ' ' | '.' }
  | { kind: 'reserved' };

const FORBIDDEN = new Set(['/', '\\', ':', '*', '?', '"', '<', '>', '|']);
// Windows reserves these as a name's stem, an extension or not; its superscript digits count too.
const RESERVED = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(\..*)?$/i;

const codePoint = (c: string) =>
  `U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`;

/** Why a name cannot be a file name, or null when it can. */
export function nameProblemOf(name: string): NameProblem | null {
  for (const c of name) {
    if (FORBIDDEN.has(c)) return { kind: 'character', character: c };
    const code = c.codePointAt(0)!;
    if (code < 0x20 || code === 0x7f) return { kind: 'character', character: codePoint(c) };
  }
  if (name.endsWith(' ')) return { kind: 'ending', character: ' ' };
  if (name.endsWith('.')) return { kind: 'ending', character: '.' };
  if (name === '' || RESERVED.test(name)) return { kind: 'reserved' };
  return null;
}

/** A name problem as a line names its fix. */
export function nameProblemText(problem: NameProblem): string {
  if (problem.kind === 'reserved') return 'a name Windows reserves: rename it';
  if (problem.character === ' ') return 'remove the trailing space';
  if (problem.character === '.') return 'remove the trailing dot';
  return `remove ${problem.character}`;
}
