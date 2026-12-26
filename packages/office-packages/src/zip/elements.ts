// How many elements markup holds, counted from its bytes before anything parses it: what a tree of it costs follows
// from them, not from its length (docs/specs/020-import-export/office-packages.md "Reading a package").

const LESS = 0x3c;
const isLetter = (byte: number | undefined): boolean =>
  byte !== undefined && (byte | 0x20) >= 0x61 && (byte | 0x20) <= 0x7a;

export function elementsIn(bytes: Uint8Array): number {
  let count = 0;
  for (let at = bytes.indexOf(LESS); at >= 0; at = bytes.indexOf(LESS, at + 1))
    if (isLetter(bytes[at + 1])) count += 1;
  return count;
}
