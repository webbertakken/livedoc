// Colours said before their space (docs/specs/035-pdf-documents/saving.md "A page written anew"). A page starts in
// grey, and a colour it sets before it names any space is drawn as the grey its first number says, however many it
// has. The reader draws it so and writes another, so it is said as that grey before the reader opens the file. Pure:
// decoded bytes in, decoded bytes out.
import { numbersIn, operationsOf, ReplacedContent, written } from './content-operations';

const SPACED: Readonly<Record<string, 'fill' | 'stroke'>> = {
  ...{ cs: 'fill', g: 'fill', rg: 'fill', k: 'fill' },
  ...{ CS: 'stroke', G: 'stroke', RG: 'stroke', K: 'stroke' },
};
const COLOURS: Readonly<Record<string, readonly ['fill' | 'stroke', string]>> = {
  ...{ sc: ['fill', 'g'], scn: ['fill', 'g'] },
  ...{ SC: ['stroke', 'G'], SCN: ['stroke', 'G'] },
};
const WORDS: ReadonlySet<string> = new Set([
  'q',
  'Q',
  ...Object.keys(SPACED),
  ...Object.keys(COLOURS),
]);

/** `content` with each colour set before any space said as a grey; null where it sets none. */
export function saidColours(content: Uint8Array): Uint8Array | null {
  let named: ReadonlySet<'fill' | 'stroke'> = new Set();
  const saved: (typeof named)[] = [];
  const replaced = new ReplacedContent(content);
  for (const operation of operationsOf(content, WORDS)) {
    const { word, operands } = operation;
    if (word === 'q') saved.push(named);
    else if (word === 'Q') named = saved.pop() ?? named;
    else if (SPACED[word]) named = new Set([...named, SPACED[word]]);
    else {
      const [side, grey] = COLOURS[word]!;
      const [first] = numbersIn(operands) ?? [];
      if (!named.has(side) && first !== undefined)
        replaced.put(operation, `${written(first)} ${grey}`);
    }
  }
  return replaced.changed ? replaced.bytes() : null;
}
