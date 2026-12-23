import { describe, expect, it } from 'vitest';
import { StandInColours } from './stand-in-colours';

// saving.md "A page written anew": colours the reader cannot write, stood in for and put back.

const bytes = (text: string) => new TextEncoder().encode(text);
const text = (content: Uint8Array) => new TextDecoder().decode(content);
const set = (content: string, spaces = ['Spot'], avoided?: ReadonlySet<number>) =>
  StandInColours.set(bytes(content), new Set(spaces), avoided);

/** What the reader makes of a stand-in: its channels as its own numbers, to nine digits. */
const asReaderWrites = (content: string) =>
  content.replace(/\d+\.\d+/g, (channel) =>
    String(Math.fround(Math.round(Number(channel) * 255) / 255)).slice(0, 11),
  );

describe('StandInColours', () => {
  it('stands in for each colour of a space not written, and puts back what the content said', () => {
    const content =
      'q /Spot cs 0.5 scn 1 1 2 2 re f /Spot CS 1 SCN 3 3 4 4 re S Q 0 g 5 5 1 1 re f';
    const stood = set(content)!;
    expect(text(stood.content)).toMatch(
      /^q (\S+ ){3}rg (\S+ ){3}rg 1 1 2 2 re f (\S+ ){3}RG (\S+ ){3}RG 3 3 4 4 re S Q 0 g 5 5 1 1 re f$/,
    );
    const back = StandInColours.putBack(bytes(asReaderWrites(text(stood.content))), stood.standIns);
    expect(text(back.content)).toBe(
      'q /Spot cs /Spot cs 0.5 scn 1 1 2 2 re f /Spot CS /Spot CS 1 SCN 3 3 4 4 re S Q 0 g 5 5 1 1 re f',
    );
    expect(back.stood.size).toBe(3);
  });

  it('gives a colour one stand-in wherever it is set, and each colour its own', () => {
    const stood = set('/Spot cs 1 scn f 0.2 scn f 1 scn f /Spot CS 1 SCN S')!;
    expect(stood.standIns.size).toBe(3);
    expect([...stood.standIns.values()].map(({ operands }) => operands)).toEqual([
      null,
      '1',
      '0.2',
    ]);
  });

  it('follows the space through saved states and other colours', () => {
    const stood = set('q /Spot cs 1 scn Q 0.4 sc /Spot cs q 0 g 0.3 sc Q 0.2 sc /Icc cs 0.1 sc')!;
    expect(text(stood.content)).toMatch(
      /Q 0\.4 sc .* q 0 g 0\.3 sc Q \S+ \S+ \S+ rg \/Icc cs 0\.1 sc$/,
    );
    expect([...stood.standIns.values()].map(({ operands }) => operands)).toEqual([
      null,
      '1',
      '0.2',
    ]);
  });

  it('keeps a pattern painted in a colour with it, and a name as the file wrote it', () => {
    const stood = set('/Sp#6ft cs 1 /Dots scn f')!;
    expect([...stood.standIns.values()].at(-1)).toEqual({
      space: '/Sp#6ft',
      spaceName: 'Spot',
      operands: '1 /Dots',
      pattern: 'Dots',
    });
    const renamed = StandInColours.putBack(stood.content, stood.standIns, () => '/LdHeld0');
    expect(text(renamed.content)).toBe('/LdHeld0 cs /LdHeld0 cs 1 /Dots scn f');
  });

  it('takes no grey, no colour the content sets and none it is told of', () => {
    const [first] = set('/Spot cs f')!.standIns.keys();
    const channels = [first! >> 16, (first! >> 8) & 0xff, first! & 0xff].map((c) => c / 255);
    const [second] = set(`/Spot cs f ${channels.join(' ')} rg f`)!.standIns.keys();
    expect(second).not.toBe(first);
    const [third] = set(
      `/Spot cs f ${channels.join(' ')} rg f`,
      ['Spot'],
      StandInColours.named({ look: [{ fill: `#${second!.toString(16).padStart(6, '0')}` }] }),
    )!.standIns.keys();
    expect([first, second]).not.toContain(third);
  });

  it('names no colour in data without one', () => {
    expect(StandInColours.named(undefined).size).toBe(0);
    expect(StandInColours.named({ text: '#fff', size: 12 }).size).toBe(0);
  });

  it('answers none for content that sets none, a picture’s own bytes never read as one', () => {
    expect(set('0.1 0.2 0.3 rg f /Icc cs 1 scn')).toBeNull();
    expect(set('BI /W 1 /H 1 ID /Spot cs 1 scn EI Q (/Spot cs) Tj % /Spot cs')).toBeNull();
  });

  it('leaves a colour near a stand-in, but not one, as the content has it', () => {
    const { standIns } = set('/Spot cs f')!;
    const [first] = standIns.keys();
    const near = `${(first! >> 16) / 255 + 0.001} ${((first! >> 8) & 0xff) / 255} ${(first! & 0xff) / 255} rg`;
    expect(text(StandInColours.putBack(bytes(near), standIns).content)).toBe(near);
    expect(text(StandInColours.putBack(bytes('0.5 rg'), standIns).content)).toBe('0.5 rg');
  });
});
