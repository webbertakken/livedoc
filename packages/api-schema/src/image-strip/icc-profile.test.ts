// docs/specs/009-elements/images.md "What a stored picture holds": a colour profile.
import { describe, expect, it } from 'vitest';
import { asciiBytes, tag, u32be } from '../image-bytes';
import { colourProfileOnly } from './icc-profile';
import { colourProfile, PHONE } from './testing-photos';

const words = (bytes: Uint8Array | null) => new TextDecoder('latin1').decode(bytes!);
/** The profile's tags by name, as a reader finds them. */
const tagsOf = (profile: Uint8Array): Record<string, Uint8Array> =>
  Object.fromEntries(
    Array.from({ length: u32be(profile, 128) }, (_, n) => {
      const at = 132 + n * 12;
      const from = u32be(profile, at + 4);
      return [
        words(profile.subarray(at, at + 4)),
        profile.subarray(from, from + u32be(profile, at + 8)),
      ];
    }),
  );

const curve = asciiBytes('curv-of-all-three');

describe('a colour profile as it is stored', () => {
  it.each([2, 4])('keeps its colours and none of its words (version %i)', (version) => {
    const made = colourProfile(
      {
        desc: asciiBytes(`desc ${PHONE}`),
        cprt: asciiBytes(`text ${PHONE}`),
        dmnd: asciiBytes(PHONE),
        rXYZ: asciiBytes('XYZ red'),
        rTRC: curve,
        gTRC: curve,
        bTRC: curve,
      },
      version,
    );
    const only = colourProfileOnly(made)!;
    expect(words(only)).not.toContain(PHONE);
    // Its own length, what it is known as, and no date, maker, model, creator or hash of the device.
    expect(u32be(only, 0)).toBe(only.length);
    expect(tag(only, 36, 'acsp')).toBe(true);
    expect([...only.subarray(48, 56), ...only.subarray(80, 128)]).toEqual(Array(56).fill(0));
    const tags = tagsOf(only);
    expect(Object.keys(tags)).toEqual(['desc', 'cprt', 'rXYZ', 'rTRC', 'gTRC', 'bTRC']);
    expect(words(tags.rXYZ!)).toBe('XYZ red');
    expect(words(tags.gTRC!)).toBe('curv-of-all-three');
    expect(words(only).split('curv-of-all-three')).toHaveLength(2);
    expect(words(tags.desc!).replaceAll('\0', '')).toContain('Colours of this picture');
    expect(colourProfileOnly(only)).toEqual(only);
  });

  it('is none where its tags overlap, so a small file never unfolds to a large one', () => {
    const made = colourProfile({ A2B0: Array<number>(500).fill(1), A2B1: [1], A2B2: [2] });
    // A2B1 and A2B2 say they hold what A2B0 holds, each from a byte further on.
    for (const [n, from] of [
      [1, 1],
      [2, 2],
    ] as const) {
      const at = 132 + n * 12;
      made.set(made.subarray(136, 140), at + 4);
      made[at + 7]! += from;
      made.set([0, 0, 1, 0xf0], at + 8);
    }
    expect(colourProfileOnly(made)).toBeNull();
  });

  it.each([
    ['is too short', new Uint8Array(100)],
    ['says it is something else', new Uint8Array(200)],
    [
      'has a tag past its end',
      (() => {
        const made = colourProfile({ rXYZ: [1, 2, 3, 4] });
        return made.subarray(0, made.length - 1);
      })(),
    ],
    [
      'names more tags than it holds',
      (() => {
        const made = colourProfile({ rXYZ: [1, 2, 3, 4] });
        made[131] = 90;
        return made;
      })(),
    ],
  ])('is none where it %s', (_, bytes) => {
    expect(colourProfileOnly(bytes)).toBeNull();
  });
});
