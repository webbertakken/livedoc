// signing.md "The signatures panel": a signature is intact, changed, or can't be checked; never trusted.
import { beforeAll, describe, expect, it } from 'vitest';
import * as asn1js from 'asn1js';
import * as pkijs from 'pkijs';
import {
  readerWasm,
  signaturesPdf,
  signedPdf,
  signedThenMarkedPdf,
  signedThenRewrittenPdf,
  twiceSignedPdf,
  visiblySignedPdf,
} from '../testing/fixtures';
import { checkSignature, checkSignatures, signedContent } from './check-signature';
import { createPdfEngine } from './index';
import { PdfReader, startReader } from './reader';
import type { SignatureHeld } from './read-signatures';

let reader: PdfReader;
let signed: Uint8Array<ArrayBuffer>;
let held: SignatureHeld;

beforeAll(async () => {
  reader = new PdfReader(await startReader(readerWasm()));
  signed = await signedPdf();
  reader.open(signed);
  [held] = reader.signatures() as [SignatureHeld];
  reader.close();
});

/** The fixture's signature bytes, changed as given and written again. */
const contentsWith = (change: (data: pkijs.SignedData) => void): Uint8Array => {
  const parsed = asn1js.fromBER(held.contents!.slice().buffer);
  const info = new pkijs.ContentInfo({ schema: parsed.result });
  const data = new pkijs.SignedData({ schema: info.content as unknown });
  change(data);
  info.content = data.toSchema(true);
  return new Uint8Array(info.toSchema().toBER(false));
};

const covered = (file: Uint8Array = signed) => signedContent(held.read.byteRange, file)!;

describe('the content a signature covers', () => {
  it('is its byte range’s two runs, the signature between them left out', () => {
    const [, first, second, last] = held.read.byteRange as [number, number, number, number];
    const content = covered();
    expect(content.length).toBe(first + last);
    expect(content.subarray(0, first)).toEqual(signed.subarray(0, first));
    expect(content.subarray(first)).toEqual(signed.subarray(second, second + last));
  });

  it('is none for a range that is not two runs from the file’s start, inside the file', () => {
    expect(signedContent([], signed)).toBeNull();
    expect(signedContent([1, 10, 20, 5], signed)).toBeNull();
    expect(signedContent([0, 10, 5, 5], signed)).toBeNull();
    expect(signedContent([0, 10, 20, signed.length], signed)).toBeNull();
  });
});

describe('checking a signature', () => {
  it('is intact where the covered bytes and the signature agree with its certificate', async () => {
    expect(await checkSignature(held.contents!, covered(), held.read.encoding)).toBe('intact');
  });

  it('is changed where a covered byte changed', async () => {
    const tampered = signed.slice();
    tampered[100] = tampered[100]! ^ 1;
    expect(await checkSignature(held.contents!, covered(tampered), held.read.encoding)).toBe(
      'changed',
    );
  });

  it('is changed where the signature itself does not verify', async () => {
    const forged = contentsWith((data) => {
      const signature = data.signerInfos[0]!.signature;
      const bytes = new Uint8Array(signature.valueBlock.valueHexView);
      bytes[bytes.length - 1] = bytes[bytes.length - 1]! ^ 1;
      data.signerInfos[0]!.signature = new asn1js.OctetString({ valueHex: bytes });
    });
    expect(await checkSignature(forged, covered(), held.read.encoding)).toBe('changed');
  });

  it('can’t be checked for a kind LiveDoc does not check', async () => {
    expect(await checkSignature(held.contents!, covered(), 'adbe.pkcs7.sha1')).toBe('unchecked');
    expect(await checkSignature(held.contents!, covered(), 'ETSI.RFC3161')).toBe('unchecked');
  });

  it('accepts both detached encodings', async () => {
    expect(await checkSignature(held.contents!, covered(), 'adbe.pkcs7.detached')).toBe('intact');
  });

  it('can’t be checked where the bytes are no signature, or name no certificate they carry', async () => {
    expect(await checkSignature(new Uint8Array([0, 17, 34]), covered(), held.read.encoding)).toBe(
      'unchecked',
    );
    const unnamed = contentsWith((data) => {
      const named = data.signerInfos[0]!.sid as pkijs.IssuerAndSerialNumber;
      named.serialNumber = new asn1js.Integer({ value: 99 });
    });
    expect(await checkSignature(unnamed, covered(), held.read.encoding)).toBe('unchecked');
  });

  it('can’t be checked for a digest LiveDoc does not know', async () => {
    const unknown = contentsWith((data) => {
      data.signerInfos[0]!.digestAlgorithm = new pkijs.AlgorithmIdentifier({
        algorithmId: '1.2.3.4',
      });
    });
    expect(await checkSignature(unknown, covered(), held.read.encoding)).toBe('unchecked');
  });
});

describe('checking a file’s signatures', () => {
  it('checks each, at most the limit, the rest not yet', async () => {
    const both = [held, held];
    expect(await checkSignatures(both, signed, 2)).toEqual(['intact', 'intact']);
    expect(await checkSignatures(both, signed, 1)).toEqual(['intact', 'not-yet']);
  });

  it('can’t check one whose bytes were not read, or whose range covers nothing that can be said', async () => {
    reader.open(signaturesPdf());
    const hand = reader.signatures();
    reader.close();
    expect(await checkSignatures(hand, signaturesPdf(), 5)).toEqual(['unchecked', 'unchecked']);
    expect(await checkSignatures([{ ...held, contents: null }], signed, 5)).toEqual(['unchecked']);
  });
});

describe('the engine’s signatures', () => {
  it('checks each on open, logs what it found, and checks one again when asked', async () => {
    const logged: string[] = [];
    const engine = await createPdfEngine({ wasm: readerWasm(), log: (line) => logged.push(line) });
    await engine.open(signed);
    expect((await engine.signatures()).map((signature) => signature.check)).toEqual(['intact']);
    expect(logged.find((line) => line.startsWith('[pdf] signatures-checked'))).toMatch(
      /^\[pdf\] signatures-checked count=1 intact=1 changed=0 unchecked=0 ms=\d+$/,
    );
    expect(await engine.checkSignature(0)).toBe('intact');
    expect(await engine.checkSignature(1)).toBe('unchecked');
  });

  it('answers the signer’s certificate as its own bytes, and none where there is none', async () => {
    const engine = await createPdfEngine({ wasm: readerWasm() });
    await engine.open(signed);
    const certificate = await engine.signatureCertificate(0);
    const parsed = pkijs.Certificate.fromBER(certificate!);
    expect(parsed.serialNumber.valueBlock.valueDec).toBe(0x1234);
    expect(await engine.signatureCertificate(1)).toBeNull();
    await engine.open(signaturesPdf());
    expect(await engine.signatureCertificate(0)).toBeNull();
    await engine.close();
    expect(await engine.checkSignature(0)).toBe('unchecked');
  });

  it('reads a file signed twice as the earlier state and the whole file, both intact', async () => {
    const engine = await createPdfEngine({ wasm: readerWasm() });
    const twice = await twiceSignedPdf();
    await engine.open(twice);
    const [first, second] = await engine.signatures();
    expect([first?.covers, first?.check, first?.reason]).toEqual([
      'earlier-state',
      'intact',
      'I approve',
    ]);
    expect([second?.covers, second?.check, second?.reason]).toEqual([
      'whole-file',
      'intact',
      'I approve too',
    ]);
    expect(second?.signedBytes).toBe(twice.length);
    await engine.open(twice.slice(0, first!.signedBytes!));
    expect((await engine.signatures()).map((one) => [one.covers, one.reason])).toEqual([
      ['whole-file', 'I approve'],
    ]);
  });

  // signing.md "The signatures panel": the changes after a signature, its signed version and the file compared.
  it('reads what changed after a signature: one more signature, a mark added on page 1', async () => {
    const logged: string[] = [];
    const engine = await createPdfEngine({ wasm: readerWasm(), log: (line) => logged.push(line) });
    await engine.open(await twiceSignedPdf());
    expect(await engine.laterChanges(0)).toEqual({
      marksAdded: [],
      marksChanged: [],
      marksRemoved: [],
      fieldsFilled: 0,
      signatures: 1,
      pages: false,
    });
    expect(await engine.laterChanges(1)).toBeNull();
    expect(logged.find((line) => line.startsWith('[pdf] later-changes-read'))).toMatch(
      /^\[pdf\] later-changes-read marks=0 fields=0 signatures=1 pages=false ms=\d+$/,
    );
    await engine.open(await signedThenMarkedPdf());
    expect(await engine.laterChanges(0)).toMatchObject({ marksAdded: [1], signatures: 0 });
  });

  it('reads none for a whole-file signature or none, and says a signed version that doesn’t open is unreadable', async () => {
    const logged: string[] = [];
    const engine = await createPdfEngine({ wasm: readerWasm(), log: (line) => logged.push(line) });
    await engine.open(signed);
    expect(await engine.laterChanges(0)).toBeNull();
    expect(await engine.laterChanges(5)).toBeNull();
    await engine.open(signaturesPdf());
    expect(await engine.laterChanges(0)).toBe('unreadable');
    // A rewrite after signing: the range ends inside the file, on bytes that are no longer the signed file.
    await engine.open(await signedThenRewrittenPdf());
    expect((await engine.signatures())[0]?.covers).toBe('earlier-state');
    expect(await engine.laterChanges(0)).toBe('unreadable');
    expect(logged.filter((line) => line.startsWith('[pdf] later-changes-unread'))).toHaveLength(2);
  });

  // signing.md "The page button": a field is its signature's where its signature names the same byte range.
  it('names the signed field each signature is the value of, and none where no field is', async () => {
    const engine = await createPdfEngine({ wasm: readerWasm() });
    const visible = await visiblySignedPdf();
    await engine.open(visible);
    const [signature] = await engine.signatures();
    expect(signature?.field).toBe('Signature_1');
    const [field] = await engine.fields(0);
    expect(field).toMatchObject({ name: 'Signature_1', type: 'signature', signed: true });
    await engine.open(signaturesPdf());
    expect((await engine.signatures()).map((one) => one.field)).toEqual(['first', null]);
  });

  it('logs nothing for a file with no signature', async () => {
    const logged: string[] = [];
    const engine = await createPdfEngine({ wasm: readerWasm(), log: (line) => logged.push(line) });
    await engine.open(signaturesPdf());
    await engine.close();
    expect(await engine.signatures()).toEqual([]);
    expect(logged.filter((line) => line.includes('signatures-checked'))).toEqual([]);
  });
});
