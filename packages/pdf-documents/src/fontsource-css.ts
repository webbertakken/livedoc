// What a Fontsource package's stylesheet (`400.css`, `700-italic.css`) says of its faces: each file and the characters
// it covers. The one list of a package's faces, so the tables made from the packages read it alike. Pure.

/**
 * Each face the stylesheet declares, in its order: its file's name without the ending, and its unicode range, written
 * without spaces, since generated tables hold thousands of them.
 */
export function fontsourceFaces(css: string): ReadonlyMap<string, string> {
  const faces = new Map<string, string>();
  for (const [, block] of css.matchAll(/@font-face\s*\{([^}]*)\}/g)) {
    const name = /url\(\.\/files\/([^)'"]+)\.woff2\)/.exec(block!)?.[1];
    const range = /unicode-range:\s*([^;]+);/.exec(block!)?.[1]?.trim() ?? '';
    if (name) faces.set(name, range.replace(/,\s+/g, ','));
  }
  return faces;
}
