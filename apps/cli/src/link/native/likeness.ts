// How alike two documents' texts are (docs/specs/027-repositories/native-files.md "Renames and moves", How alike):
// the characters of the paragraphs both hold, each paragraph counting its length and one for its break, over those of
// the larger text, as git counts the lines a rename keeps. Pure.

const weightOf = (paragraph: string) => paragraph.length + 1;

const totalOf = (paragraphs: readonly string[]) =>
  paragraphs.reduce((sum, p) => sum + weightOf(p), 0);

export function likeness(a: readonly string[], b: readonly string[]): number {
  const larger = Math.max(totalOf(a), totalOf(b));
  if (larger === 0) return 1;
  const left = new Map<string, number>();
  for (const p of a) left.set(p, (left.get(p) ?? 0) + 1);
  let shared = 0;
  for (const p of b) {
    const n = left.get(p) ?? 0;
    if (n === 0) continue;
    left.set(p, n - 1);
    shared += weightOf(p);
  }
  return shared / larger;
}
