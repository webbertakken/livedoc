// What the CLI's bundle holds in place of pkijs and asn1js (docs/specs/015-api/cli.md CLI54): the CLI never signs a
// PDF, reads a certificate or checks a signature, so the certificate libraries under the PDF writer's signing stay
// out of the package. The writer defines a class over `CryptoEngine` as it loads, so that one is a class; every
// other name throws if anything ever reaches it, naming why. `build.test.ts` fails if either returns to the bundle.

const absent = (name) =>
  class {
    constructor() {
      throw new Error(`${name} is not in the LiveDoc CLI: it never signs or checks a signature`);
    }
  };
const refused = (name) => () => {
  throw new Error(`${name} is not in the LiveDoc CLI: it never signs or checks a signature`);
};

export class CryptoEngine {}
export const engine = undefined;
export const setEngine = refused('setEngine');
export const getCrypto = refused('getCrypto');
export const createCMSECDSASignature = refused('createCMSECDSASignature');
export const AlgorithmIdentifier = absent('AlgorithmIdentifier');
export const Attribute = absent('Attribute');
export const BasicOCSPResponse = absent('BasicOCSPResponse');
export const Certificate = absent('Certificate');
export const ContentInfo = absent('ContentInfo');
export const CRLDistributionPoints = absent('CRLDistributionPoints');
export const EncapsulatedContentInfo = absent('EncapsulatedContentInfo');
export const EncryptedContentInfo = absent('EncryptedContentInfo');
export const GeneralName = absent('GeneralName');
export const GeneralNames = absent('GeneralNames');
export const InfoAccess = absent('InfoAccess');
export const IssuerAndSerialNumber = absent('IssuerAndSerialNumber');
export const IssuerSerial = absent('IssuerSerial');
export const OCSPResponse = absent('OCSPResponse');
export const PFX = absent('PFX');
export const PrivateKeyInfo = absent('PrivateKeyInfo');
export const SignedAndUnsignedAttributes = absent('SignedAndUnsignedAttributes');
export const SignedData = absent('SignedData');
export const SignerInfo = absent('SignerInfo');

// asn1js, as the writer's signing imports it.
export const Boolean = absent('Boolean');
export const Constructed = absent('Constructed');
export const Integer = absent('Integer');
export const Null = absent('Null');
export const ObjectIdentifier = absent('ObjectIdentifier');
export const OctetString = absent('OctetString');
export const Sequence = absent('Sequence');
export const UTCTime = absent('UTCTime');
export const fromBER = refused('fromBER');
