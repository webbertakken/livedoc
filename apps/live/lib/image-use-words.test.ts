import { describe, expect, it } from 'vitest';
import { imageDeleteDetail, imageUseBadge } from './image-use-words';

const shown = (id: string) => ({ id, name: id });
const past = (id: string) => ({ id, name: id, inVersions: true as const });

describe('imageUseBadge', () => {
  it.each([
    [[], null],
    [[shown('a')], 'Used in 1 document'],
    [[shown('a'), shown('b'), past('c')], 'Used in 2 documents'],
    [[past('a')], 'In 1 version history'],
    [[past('a'), past('b')], 'In 2 version histories'],
  ])('says %j as %s', (uses, words) => {
    expect(imageUseBadge(uses)).toBe(words);
  });
});

describe('imageDeleteDetail', () => {
  it('names the documents that show it and the version histories that hold it', () => {
    const detail = imageDeleteDetail([shown('a'), past('b')]);
    expect(detail).toContain('attached to 1 document:');
    expect(detail).toContain('The version history of 1 document still shows it');
  });

  it('says an image nothing holds goes for good', () => {
    expect(imageDeleteDetail([])).toContain('permanently removed');
  });
});
