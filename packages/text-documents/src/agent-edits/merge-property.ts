// One property merged three ways (docs/specs/027-repositories/native-files.md "A text document", both moved): only
// the file changed it, taken; only the tab, or both alike, kept; both otherwise, a clash. Pure.

/** What one property's three values make: the tab's kept, the file's taken, or both changed differently. */
export type PropertyMerge = 'keep' | 'take' | 'conflict';

/** Three-way of one property's meaning (each a `stableKey`). */
export function mergeProperty(base: string, ours: string, file: string): PropertyMerge {
  if (file === base || ours === file) return 'keep';
  return ours === base ? 'take' : 'conflict';
}
