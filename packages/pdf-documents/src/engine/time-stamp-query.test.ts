// signing.md "The relay": the api relays only a well-formed RFC 3161 time stamp query: version 1, its imprint a
// SHA-256, SHA-384 or SHA-512 digest of that digest's length, and nothing after it.
import * as asn1js from 'asn1js';
import * as pkijs from 'pkijs';
import { describe, expect, it } from 'vitest';
import { isTimeStampQuery } from './time-stamp-query';

const SHA256 = '2.16.840.1.101.3.4.2.1';
const SHA1 = '1.3.14.3.2.26';

function query({ version = 1, algorithm = SHA256, length = 32 } = {}): Uint8Array {
  const request = new pkijs.TimeStampReq({
    version,
    messageImprint: new pkijs.MessageImprint({
      hashAlgorithm: new pkijs.AlgorithmIdentifier({ algorithmId: algorithm }),
      hashedMessage: new asn1js.OctetString({ valueHex: new Uint8Array(length).fill(7).buffer }),
    }),
    certReq: true,
    nonce: new asn1js.Integer({ value: 42 }),
  });
  return new Uint8Array(request.toSchema().toBER(false));
}

describe('isTimeStampQuery', () => {
  it('takes a well-formed query over a SHA-2 digest', () => {
    expect(isTimeStampQuery(query())).toBe(true);
    expect(isTimeStampQuery(query({ algorithm: '2.16.840.1.101.3.4.2.3', length: 64 }))).toBe(true);
  });

  it('refuses another version, another digest, a digest of the wrong length, or bytes after it', () => {
    expect(isTimeStampQuery(query({ version: 2 }))).toBe(false);
    expect(isTimeStampQuery(query({ algorithm: SHA1, length: 20 }))).toBe(false);
    expect(isTimeStampQuery(query({ length: 31 }))).toBe(false);
    expect(isTimeStampQuery(Uint8Array.of(...query(), 0))).toBe(false);
  });

  it('refuses bytes that are no query', () => {
    expect(isTimeStampQuery(new Uint8Array())).toBe(false);
    expect(isTimeStampQuery(Uint8Array.of(0x30, 0x03, 0x02, 0x01, 0x01))).toBe(false);
    expect(isTimeStampQuery(Uint8Array.of(0x04, 0x01, 0x00))).toBe(false);
  });
});
