// Stand-in colours (docs/specs/035-pdf-documents/saving.md "A page written anew"): the reader draws a colour of a spot,
// calibrated, Lab or indexed space, or a pattern painted in one, and writes none, so what it wrote anew would be black.
// Each such colour of a page's content is given a colour of its own the reader does write, before the reader opens the
// file; once it has written the page, each is found again by that colour and what the content said is put back. A
// stand-in is a colour of 8 bits a channel, as the reader hands colours over where it draws an object anew: a word
// typed in a spot colour stays in it. Pure: decoded bytes in, decoded bytes out.
import { numbersIn, operationsOf, ReplacedContent } from './content-operations';

/** What a content stream said of one colour: its space as written and by name, and its operands, none for the space's own first colour. */
export type StoodInFor = {
  readonly space: string;
  readonly spaceName: string;
  readonly operands: string | null;
  /** The pattern painted in the colour, where one is. */
  readonly pattern: string | null;
};

/** What each stand-in stands for, by its key. */
export type StandIns = ReadonlyMap<number, StoodInFor>;

/** Where stand-ins are looked for first: a colour no page is likely to hold, and no person to pick. */
const FIRST = 0x6b_3f_a7;
/** The operators the reader writes a stand-in with. */
const STAND_IN_OPERATORS: ReadonlySet<string> = new Set(['rg', 'RG']);

/** The step between them: odd, so every colour is reached before one comes round again. */
const STEP = 0x03_1d_59;
const EVERY_COLOUR = 0x1_00_00_00;
/** How far from a whole 8-bit value a channel written by the reader may lie. */
const CHANNEL_SLACK = 0.01;

const SPACE_OPERATORS: ReadonlySet<string> = new Set(['cs', 'CS']);
const COLOUR_OPERATORS: ReadonlySet<string> = new Set(['sc', 'scn', 'SC', 'SCN']);
/** The operators that name a colour of a device space, and so leave the space set before. */
const DEVICE_OPERATORS: ReadonlySet<string> = new Set(['g', 'rg', 'k', 'G', 'RG', 'K']);
/** The operators that set a colour, or keep and bring back the ones set. */
const SET_COLOURS: ReadonlySet<string> = new Set([
  'q',
  'Q',
  ...SPACE_OPERATORS,
  ...COLOUR_OPERATORS,
  ...DEVICE_OPERATORS,
]);

const packed = (r: number, g: number, b: number): number => r * 0x1_00_00 + g * 0x1_00 + b;

/** The 8-bit colour three operands name; null where they are not three, or lie between two such colours. */
function colourOf(operands: string, slack = 0.5): number | null {
  const channels = numbersIn(operands);
  if (channels?.length !== 3) return null;
  const whole = channels.map((channel) => Math.round(channel * 255));
  return whole.every(
    (channel, at) =>
      channel >= 0 && channel <= 255 && Math.abs(channels[at]! * 255 - channel) <= slack,
  )
    ? packed(whole[0]!, whole[1]!, whole[2]!)
    : null;
}

/** A colour as LiveDoc's own data writes one. */
const HEX_COLOUR = /"#([0-9a-f]{6})"/gi;

const isStroke = (word: string): boolean => word === word.toUpperCase();

export const StandInColours = {
  /** Every colour plain data names, so none is taken for a stand-in where it is drawn. */
  named: (data: unknown): ReadonlySet<number> =>
    new Set(
      [...(JSON.stringify(data) ?? '').matchAll(HEX_COLOUR)].map(([, hex]) =>
        Number.parseInt(hex!, 16),
      ),
    ),

  /**
   * `content` with each colour of the spaces `unwritten` set as a stand-in, and what each stands for; null where it
   * sets none. No stand-in is a colour the content names itself, nor one of `avoided`.
   */
  set: (
    content: Uint8Array,
    unwritten: ReadonlySet<string>,
    avoided: ReadonlySet<number> = new Set(),
  ): { readonly content: Uint8Array; readonly standIns: StandIns } | null => {
    const operations = [...operationsOf(content, SET_COLOURS)];
    if (
      !operations.some(({ word, names }) => SPACE_OPERATORS.has(word) && unwritten.has(names[0]!))
    )
      return null;
    const taken = new Set(avoided);
    for (const { operands } of operations) {
      const colour = colourOf(operands);
      if (colour !== null) taken.add(colour);
    }
    const standIns = new Map<number, StoodInFor>();
    const known = new Map<string, number>();
    let next = FIRST;
    const standInFor = (stood: StoodInFor): string => {
      const key = `${stood.space} ${stood.operands ?? ''}`;
      let colour = known.get(key);
      if (colour === undefined) {
        // A grey would be taken for one: the reader writes an equal red, green and blue alike.
        const grey = (each: number) =>
          each >> 16 === ((each >> 8) & 0xff) && ((each >> 8) & 0xff) === (each & 0xff);
        while (taken.has(next) || grey(next)) next = (next + STEP) % EVERY_COLOUR;
        colour = next;
        taken.add(colour);
        known.set(key, colour);
        standIns.set(colour, stood);
      }
      return [colour >> 16, (colour >> 8) & 0xff, colour & 0xff]
        .map((channel) => (channel / 255).toFixed(6))
        .join(' ');
    };
    type Space = { readonly space: string; readonly spaceName: string } | null;
    let set: { readonly fill: Space; readonly stroke: Space } = { fill: null, stroke: null };
    const saved: (typeof set)[] = [];
    const written = new ReplacedContent(content);
    for (const operation of operations) {
      const { word, operands, names } = operation;
      if (word === 'q') saved.push(set);
      else if (word === 'Q') set = saved.pop() ?? set;
      else {
        const side = isStroke(word) ? 'stroke' : 'fill';
        if (DEVICE_OPERATORS.has(word)) {
          set = { ...set, [side]: null };
          continue;
        }
        if (SPACE_OPERATORS.has(word)) {
          const name = names[0];
          const space =
            name !== undefined && unwritten.has(name) ? { space: operands, spaceName: name } : null;
          set = { ...set, [side]: space };
          if (!space) continue;
        }
        const space = set[side];
        if (!space) continue;
        const own = COLOUR_OPERATORS.has(word)
          ? { operands, pattern: names[0] ?? null }
          : { operands: null, pattern: null };
        written.put(
          operation,
          `${standInFor({ ...space, ...own })} ${side === 'fill' ? 'rg' : 'RG'}`,
        );
      }
    }
    return { content: written.bytes(), standIns };
  },

  /**
   * `content` with what each stand-in stands for put back, and which were; `spaceOf` names a colour's space as the
   * page's resources now do.
   */
  putBack: (
    content: Uint8Array,
    standIns: StandIns,
    spaceOf: (stood: StoodInFor) => string = ({ space }) => space,
  ): { readonly content: Uint8Array; readonly stood: ReadonlySet<StoodInFor> } => {
    const stood = new Set<StoodInFor>();
    const written = new ReplacedContent(content);
    for (const operation of operationsOf(content, STAND_IN_OPERATORS)) {
      const { word, operands } = operation;
      const colour = colourOf(operands, CHANNEL_SLACK);
      const own = colour === null ? undefined : standIns.get(colour);
      if (!own) continue;
      stood.add(own);
      const [setSpace, setColour] = word === 'rg' ? ['cs', 'scn'] : ['CS', 'SCN'];
      written.put(
        operation,
        `${spaceOf(own)} ${setSpace}${own.operands === null ? '' : ` ${own.operands} ${setColour}`}`,
      );
    }
    return { content: written.bytes(), stood };
  },
} as const;
