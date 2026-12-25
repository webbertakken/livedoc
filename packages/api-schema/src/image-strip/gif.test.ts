// docs/specs/009-elements/images.md "What a stored picture holds": a GIF.
import { describe, expect, it } from 'vitest';
import { asciiBytes, joined } from '../image-bytes';
import { strippedGif } from './gif';
import { film, gif, gifFrame, PHONE, PLACE, toldBy } from './testing-photos';

const blocks = (text: string) => [text.length, ...asciiBytes(text), 0];
const comment = [0x21, 0xfe, ...blocks(PHONE)];
const control = [0x21, 0xf9, 4, 1, 20, 0, 0, 0];
const plainText = [0x21, 0x01, 12, ...Array<number>(12).fill(1), ...blocks(PLACE)];
const application = (name: string, data: number[]) => [
  0x21,
  0xff,
  11,
  ...asciiBytes(name),
  ...data,
];
const repeats = application('NETSCAPE2.0', [3, 1, 5, 0, 0]);
const coloured = [0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0x80, 9, 9, 9, 8, 8, 8, 2, 2, 0x44, 0x01, 0];

describe('a GIF as it is stored', () => {
  it('holds its frames, how long each stays and how often they repeat, and nothing beside them', () => {
    const noted = gif(
      application('XMP DataXMP', blocks(PLACE)),
      application('NETSCAPE2.0', [3, 1, 5, 0, ...blocks(PHONE)]),
      [...control.slice(0, -1), ...blocks(PHONE)],
      comment,
      gifFrame,
      control,
      plainText,
      coloured,
    );
    expect(toldBy(noted)).toHaveLength(2);
    expect(toldBy(joined([noted, film]))).toHaveLength(3);
    expect(strippedGif(joined([noted, film]))).toEqual(gif(repeats, control, gifFrame, coloured));
  });

  it('keeps a picture without a colour table of its own as it is', () => {
    const bare = joined([asciiBytes('GIF87a'), [1, 0, 1, 0, 0, 0, 0], coloured, [0x3b]]);
    expect(strippedGif(bare)).toEqual(bare);
  });

  it.each([
    ['a repeat of another kind', application('NETSCAPE2.0', [5, 2, 0, 0, 0, 9, 0])],
    ['a control of another length', [0x21, 0xf9, 2, 1, 1, 0]],
  ])('drops %s', (_, block) => {
    expect(strippedGif(gif(block, gifFrame))).toEqual(gif(gifFrame));
  });

  it('keeps one cut off as far as it goes, and ends at what is no part of a GIF', () => {
    const cut = joined([gif(gifFrame).subarray(0, -1), coloured.slice(0, -2)]);
    expect(strippedGif(cut)).toEqual(joined([cut, [0, 0x3b]]));
    expect(strippedGif(joined([gif(gifFrame).subarray(0, -1), film]))).toEqual(gif(gifFrame));
    expect(strippedGif(joined([gif(gifFrame).subarray(0, -1), [0x2c, 0, 0]]))).toEqual(
      gif(gifFrame),
    );
  });

  it.each([
    ['its head is cut off', Uint8Array.from(asciiBytes('GIF89a'))],
    ['it holds no frame', gif(comment)],
  ])('is refused where %s', (_, bytes) => {
    expect(strippedGif(bytes)).toBeNull();
  });
});
