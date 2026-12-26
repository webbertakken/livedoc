// redaction-and-protection.md "The test of a redaction": the file, not the page. Every way a page may draw something and
// every place a file may say it again, redacted, and the file written searched through: its bytes, every stream unpacked,
// strings written in hexadecimal and in two bytes a letter.
import { inflateSync } from 'node:zlib';
import { beforeAll, describe, expect, it } from 'vitest';
import { readerWasm } from '../testing/fixtures';
import { ELSEWHERE_BOX, redactionWays, WAY_BOX } from '../testing/redaction-ways';
import { applyRedactions } from './apply-redactions';
import { startReader, type Pdfium } from './reader';

let pdfium: Pdfium;

beforeAll(async () => {
  pdfium = await startReader(readerWasm());
});

const unpacked = (data: Buffer): string => {
  // A stream's end may be written after one or two bytes that are no part of it.
  for (const past of [0, 1, 2])
    try {
      return inflateSync(data.subarray(0, data.length - past)).toString('latin1');
    } catch {
      // Not packed so.
    }
  return '';
};

function everythingIn(bytes: Uint8Array): string {
  const raw = Buffer.from(bytes).toString('latin1');
  const streams = [...raw.matchAll(/stream\r?\n/g)].map((match) => {
    const from = match.index + match[0].length;
    return unpacked(Buffer.from(raw.slice(from, raw.indexOf('endstream', from)), 'latin1'));
  });
  const all = [raw, ...streams].join('\n');
  const hex = [...all.matchAll(/<([0-9A-Fa-f\s]{6,})>/g)].map((match) =>
    Buffer.from(match[1]!.replace(/\s/g, ''), 'hex').toString('latin1'),
  );
  const said = [all, ...hex].join('\n');
  return `${said}\n${said.replaceAll('\0', '')}`;
}

const found = (bytes: Uint8Array, secret: readonly (string | RegExp)[]): string[] => {
  const all = everythingIn(bytes);
  return secret
    .filter((each) => (typeof each === 'string' ? all.includes(each) : each.test(all)))
    .map(String);
};

const applied = async (pdf: Uint8Array): Promise<Uint8Array> => {
  const done = await applyRedactions(pdfium, pdf, null);
  if (!done.ok) throw new Error(done.why);
  return done.bytes;
};

const UNDER = redactionWays(WAY_BOX);
const ELSEWHERE = redactionWays(ELSEWHERE_BOX);
/** Where these lie is not to be known, or is said to be the whole page, so a box anywhere meets them. */
const MET_ANYWHERE: readonly string[] = ['mesh', 'an operator no reader knows, in a form'];

describe('what a redaction covers, however it is drawn or said', () => {
  it.each(Object.keys(UNDER))('is gone from the file: %s', async (way) => {
    const { pdf, secret } = UNDER[way]!;
    expect(found(await applied(pdf), secret)).toEqual([]);
  });

  it.each(Object.keys(ELSEWHERE).filter((way) => !MET_ANYWHERE.includes(way)))(
    'stays under no redaction, and is found: %s',
    async (way) => {
      const { pdf, secret } = ELSEWHERE[way]!;
      expect(found(pdf, secret).length).toBeGreaterThan(0);
      expect(found(await applied(pdf), secret)).toEqual(found(pdf, secret));
    },
  );
});
