// Whether a DSS in the file already names a signature (docs/specs/035-pdf-documents/signing.md "Which signature, and
// whether a DSS names it"): its VRI holds the SHA-1 of the signature's value, upper-case hexadecimal, as PAdES writes
// it. A file whose bytes never say /VRI names none, and is not read further.
import { PDF, PdfDict } from '@libpdf/core';

const VRI = new TextEncoder().encode('/VRI');

/** Whether `bytes` hold `needle` anywhere. */
function holds(bytes: Uint8Array, needle: Uint8Array): boolean {
  outer: for (
    let at = bytes.indexOf(needle[0]!);
    at !== -1;
    at = bytes.indexOf(needle[0]!, at + 1)
  ) {
    for (let n = 1; n < needle.length; n += 1) if (bytes[at + n] !== needle[n]) continue outer;
    return true;
  }
  return false;
}

const sha1Hex = async (bytes: Uint8Array) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-1', bytes.slice()))]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();

/** For each signature value, whether the file's DSS names it; all false where the file has no VRI or can't be read. */
export async function namedByDss(
  file: Uint8Array,
  values: readonly (Uint8Array | null)[],
): Promise<boolean[]> {
  const none = values.map(() => false);
  if (values.length === 0 || !holds(file, VRI)) return none;
  let keys: Set<string>;
  try {
    const pdf = await PDF.load(file);
    const dss = pdf.getCatalog().get('DSS');
    const dict = dss?.type === 'ref' ? pdf.getObject(dss) : dss;
    const vri = dict instanceof PdfDict ? dict.get('VRI') : undefined;
    const vriDict = vri?.type === 'ref' ? pdf.getObject(vri) : vri;
    if (!(vriDict instanceof PdfDict)) return none;
    keys = new Set([...vriDict].map(([key]) => key.value.toUpperCase()));
  } catch {
    return none;
  }
  return Promise.all(values.map(async (value) => (value ? keys.has(await sha1Hex(value)) : false)));
}
