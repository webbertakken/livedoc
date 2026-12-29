import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { markFaceRegionDataSource, markFaceSlicesSource } from './engine/mark-face-region-table';
import {
  boxFaceRangesOf,
  boxFaceRangesSource,
  markFaceDataSource,
  markFaceFilesOf,
  markFaceHashesSource,
  markFaceUrlsSource,
  markFontDataSource,
} from './engine/mark-face-table';
import { faceRange } from './fontsource-css';
import { MARK_FACE_DATA } from './mark-face-data';
import { MARK_FACE_REGIONS } from './mark-face-families';
import { MARK_FONT_DATA } from './mark-font-data';
import { MARK_FACE_HASHES } from './mark-face-hashes';
import { MarkFaceSlices } from './mark-face-slices';
import { markFaceFiles } from './testing/fixtures';
import { boxFaceFiles } from './box-faces';

const source = (name: string) => readFileSync(new URL(`./${name}`, import.meta.url), 'utf8');

// marks.md "Laying out": the table is generated from the very files LiveDoc serves; a test fails while they differ.
describe('the table of the mark faces', () => {
  it('is what the Fontsource packages make of it', async () => {
    expect(await markFaceDataSource(markFaceFiles)).toBe(source('mark-face-data.ts'));
  });

  it('is what the Fontsource packages make of the fonts a Text or a Callout may be set in', async () => {
    expect(await markFontDataSource(markFaceFiles)).toBe(source('mark-font-data.ts'));
    expect(MARK_FONT_DATA.find((face) => face.id === 'lora-latin-ext-400')?.file).toBe(
      'lora/files/lora-latin-ext-400-normal.woff2',
    );
  });

  it('is what the Fontsource packages make of the ranges of a text box’s faces', async () => {
    expect(boxFaceRangesSource(await boxFaceRangesOf(markFaceFiles))).toBe(
      source('box-face-ranges.ts'),
    );
  });

  it('is what the Fontsource slices make of Chinese, Japanese and Korean', async () => {
    expect(await markFaceRegionDataSource(markFaceFiles)).toBe(source('mark-face-region-data.ts'));
    for (const { region } of MARK_FACE_REGIONS)
      expect(await markFaceSlicesSource(markFaceFiles, region)).toBe(
        source(`mark-face-slices-${region}.ts`),
      );
  });

  it('names the file of each face, the fonts after the mark faces, as an asset of the app', () => {
    const marks = [...MARK_FACE_DATA, ...MARK_FONT_DATA].map((face) => face.file);
    // editing-text.md "Missing glyphs": a text box's faces follow, each served style's subsets, once each.
    expect(markFaceFilesOf()).toEqual([...new Set([...marks, ...boxFaceFiles()])]);
    expect(markFaceFilesOf()).toContain('arimo/files/arimo-latin-ext-700-italic.woff2');
    expect(markFaceFilesOf()).not.toContain(
      'comic-neue/files/comic-neue-latin-ext-400-normal.woff2',
    );
    expect(markFaceUrlsSource(markFaceFilesOf())).toBe(source('mark-face-urls.ts'));
  });

  it('keys every face file and every slice by the SHA-256 of its bytes, for the room to take', async () => {
    const slices = await Promise.all(
      MARK_FACE_REGIONS.map(({ region }) => MarkFaceSlices.load(region)),
    );
    const files = [...markFaceFilesOf(), ...slices.flat().map((slice) => slice.file)];
    expect(await markFaceHashesSource(files, markFaceFiles)).toBe(source('mark-face-hashes.ts'));
    expect(Object.keys(MARK_FACE_HASHES)).toHaveLength(new Set(files).size);
  });

  it('leaves Latin’s block to the latin face, an emoji face keeping what a keycap is built of', () => {
    const declared = 'U+0, U+D, U+20-23, U+A0, U+F0-101, U+200D';
    expect(faceRange('latin', declared)).toBe(declared);
    expect(faceRange('greek', declared)).toBe('U+100-101,U+200D');
    expect(faceRange('emoji', 'U+0, U+D, U+20-23, U+A0, U+200D')).toBe('U+0,U+21,U+22,U+23,U+200D');
  });
});
