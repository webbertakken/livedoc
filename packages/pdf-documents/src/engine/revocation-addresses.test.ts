// signing.md "The revocation relay": the addresses a certificate names, http or https alone, and the OCSP request for
// it; nothing read from bytes that are not one certificate.
import * as asn1js from 'asn1js';
import * as pkijs from 'pkijs';
import { describe, expect, it } from 'vitest';
import { TEST_PKI_CRL, TEST_PKI_OCSP, testPki } from '../testing/fixtures';
import { looksDer, ocspRequestOf, revocationAddresses } from './revocation-addresses';

describe('revocationAddresses', () => {
  it("reads an issued certificate's OCSP responder and CRL distribution point", async () => {
    const pki = await testPki();
    expect(revocationAddresses(pki.signerCertificate)).toEqual({
      ocsp: [TEST_PKI_OCSP],
      crl: [TEST_PKI_CRL],
    });
  });

  it('reads none from a root that names none, and nothing from bytes that are no certificate', async () => {
    const pki = await testPki();
    expect(revocationAddresses(pki.root)).toEqual({ ocsp: [], crl: [] });
    expect(revocationAddresses(new Uint8Array([0x30, 0x00]))).toBeNull();
    const trailing = new Uint8Array([...pki.root, 0]);
    expect(revocationAddresses(trailing)).toBeNull();
  });
});

describe('ocspRequestOf', () => {
  it('asks for the certificate by a SHA-1 CertID under its issuer', async () => {
    const pki = await testPki();
    const request = await ocspRequestOf(pki.signerCertificate, pki.root);
    if (!request) throw new Error('no request');
    const read = new pkijs.OCSPRequest({ schema: asn1js.fromBER(request.slice().buffer).result });
    const [asked] = read.tbsRequest.requestList;
    expect(asked?.reqCert.hashAlgorithm.algorithmId).toBe('1.3.14.3.2.26');
    expect(looksDer(request)).toBe(true);
    expect(await ocspRequestOf(new Uint8Array([1]), pki.root)).toBeNull();
  });
});

describe('looksDer', () => {
  it('takes a SEQUENCE and refuses anything else', () => {
    expect(looksDer(new Uint8Array([0x30, 0x03]))).toBe(true);
    expect(looksDer(new TextEncoder().encode('<html>'))).toBe(false);
    expect(looksDer(new Uint8Array())).toBe(false);
  });
});
