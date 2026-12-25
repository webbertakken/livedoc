// A picture's colour profile (ICC.1:2022) with its colours alone (docs/specs/009-elements/images.md "What a stored
// picture holds"): the tags that turn its numbers into colours stay as they are; its names, dates, makers, serial
// numbers and calibration notes go. The two texts every profile must carry say the same in each.
import { asciiBytes, joined, nameAt, tag, u16beBytes, u32be, u32beBytes } from '../image-bytes';

const HEADER_BYTES = 128;
const TAG_BYTES = 12;
/** More tags than any profile holds; past it the table is not one. */
const MAX_TAGS = 100;

const COLOUR_TAGS = new Set(
  `wtpt bkpt chad chrm cicp gamt rXYZ gXYZ bXYZ rTRC gTRC bTRC kTRC A2B0 A2B1 A2B2 B2A0 B2A1 B2A2
   D2B0 D2B1 D2B2 D2B3 B2D0 B2D1 B2D2 B2D3`.split(/\s+/),
);

const DESCRIPTION = 'Colours of this picture';
const COPYRIGHT = 'Not stated';

/** A text as a version 4 profile holds it: one language, in UTF-16. */
const localised = (text: string): number[] => [
  ...[...asciiBytes('mluc'), 0, 0, 0, 0, ...u32beBytes(1), ...u32beBytes(12)],
  ...[...asciiBytes('enUS'), ...u32beBytes(text.length * 2), ...u32beBytes(28)],
  ...asciiBytes(text).flatMap((code) => u16beBytes(code)),
];

/** A description as a version 2 profile holds it: the text, then the two forms of it nobody fills. */
const described = (text: string): number[] => [
  ...[...asciiBytes('desc'), 0, 0, 0, 0, ...u32beBytes(text.length + 1), ...asciiBytes(text), 0],
  ...Array<number>(4 + 4 + 2 + 1 + 67).fill(0),
];

const plain = (text: string): number[] => [
  ...asciiBytes('text'),
  0,
  0,
  0,
  0,
  ...asciiBytes(text),
  0,
];

const padded = (data: Uint8Array | readonly number[]): (Uint8Array | readonly number[])[] => [
  data,
  Array<number>((4 - (data.length % 4)) % 4).fill(0),
];

/** The header without when, by whom and for which device the profile was made. */
function plainHeader(profile: Uint8Array): Uint8Array {
  const header = profile.slice(0, HEADER_BYTES);
  header.fill(0, 4, 8); // the preferred colour module
  header.set([0x07, 0xd0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0], 24); // made on 1 January 2000
  header.fill(0, 40, 44); // the platform it was made on
  header.fill(0, 48, 56); // the device's maker and model
  header.fill(0, 80); // who made the profile, the hash it is known by, and what is reserved
  return header;
}

/** The profile with its colours alone; null where the bytes are no profile that can be read. */
export function colourProfileOnly(profile: Uint8Array): Uint8Array<ArrayBuffer> | null {
  if (profile.length < HEADER_BYTES + 4 || !tag(profile, 36, 'acsp')) return null;
  const count = u32be(profile, HEADER_BYTES);
  if (count > MAX_TAGS || HEADER_BYTES + 4 + count * TAG_BYTES > profile.length) return null;
  const said: [string, Uint8Array | number[], string][] =
    profile[8]! >= 4
      ? [
          ['desc', localised(DESCRIPTION), 'desc'],
          ['cprt', localised(COPYRIGHT), 'cprt'],
        ]
      : [
          ['desc', described(DESCRIPTION), 'desc'],
          ['cprt', plain(COPYRIGHT), 'cprt'],
        ];
  const tags = said;
  // The bytes its tags name: more than the profile holds means they overlap, and it is no profile but a bomb.
  const named = new Map<string, number>();
  for (let n = 0; n < count; n += 1) {
    const at = HEADER_BYTES + 4 + n * TAG_BYTES;
    const name = nameAt(profile, at);
    const [from, size] = [u32be(profile, at + 4), u32be(profile, at + 8)];
    if (from + size > profile.length) return null;
    if (!COLOUR_TAGS.has(name)) continue;
    // Tags may share their data (the three curves often do): the place they came from is what they share it by.
    const shared = `${from} ${size}`;
    named.set(shared, size);
    tags.push([name, profile.subarray(from, from + size), shared]);
  }
  if ([...named.values()].reduce((sum, size) => sum + size, 0) > profile.length) return null;
  const placed = new Map<string, number>();
  const table: number[] = [];
  const data: (Uint8Array | readonly number[])[] = [];
  let end = HEADER_BYTES + 4 + tags.length * TAG_BYTES;
  for (const [name, bytes, shared] of tags) {
    if (!placed.has(shared)) {
      placed.set(shared, end);
      const parts = padded(bytes);
      data.push(...parts);
      end += parts[0]!.length + parts[1]!.length;
    }
    table.push(
      ...asciiBytes(name),
      ...u32beBytes(placed.get(shared)!),
      ...u32beBytes(bytes.length),
    );
  }
  const only = joined([plainHeader(profile), u32beBytes(tags.length), table, ...data]);
  only.set(u32beBytes(only.length), 0);
  return only;
}
