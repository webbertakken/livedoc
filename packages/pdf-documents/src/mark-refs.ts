// A mark's ref (docs/specs/035-pdf-documents/agents.md "How each view reads": marks): the shortest start of its id,
// four characters at least, that no other mark's id shares. Views print it; a changeset names a mark by it, or by its
// whole id.

/** A ref a line in: the mark's id up to the shortest start no other mark shares, four characters at least. */
export function markRefs(ids: readonly string[]): (id: string) => string {
  return (id) => {
    let length = Math.min(4, id.length);
    while (
      length < id.length &&
      ids.some((other) => other !== id && other.startsWith(id.slice(0, length)))
    )
      length += 1;
    return id.slice(0, length);
  };
}

/** The one id `ref` names: the id itself, else the one id it starts; null where it names none, or several. */
export function markOfRef(ids: readonly string[], ref: string): string | null {
  if (ids.includes(ref)) return ref;
  const starting = [...new Set(ids.filter((id) => id.startsWith(ref)))];
  return starting.length === 1 ? starting[0]! : null;
}
