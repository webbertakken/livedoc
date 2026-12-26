// What a program writes of its own save (docs/specs/035-pdf-documents/signing.md "What came after a signature is said
// whole"): when the file was changed, by which program, and the save's own number, in the information dictionary and
// the metadata. Those alone may differ without being named; a title, an author or any other word may not.
import { PdfDict, PdfRef, PdfStream, type PDF } from '@libpdf/core';
import { changedKeys, same, type LaterJudging } from './later-judging';

const SAVE_KEYS = ['ModDate', 'Producer'];
const SAVE_PROPERTIES = [
  'x:xmptk',
  ...['xmp:ModifyDate', 'xmp:MetadataDate', 'pdf:Producer', 'xmpMM:InstanceID'],
  'xmpMM:VersionID',
].join('|');
const AS_ELEMENT = new RegExp(`<(${SAVE_PROPERTIES})>[^<]*</\\1>`, 'g');
const AS_ATTRIBUTE = new RegExp(`\\s(?:${SAVE_PROPERTIES})=(?:"[^"<]*"|'[^'<]*')`, 'g');

/** The metadata with what names the save taken out, white space aside. */
function metadataSaid(pdf: PDF): string | null {
  const named = pdf.getCatalog().get('Metadata');
  const stream = named instanceof PdfRef ? pdf.getObject(named) : named;
  if (!(stream instanceof PdfStream)) return null;
  const text = new TextDecoder().decode(stream.getDecodedData());
  return text.replace(AS_ELEMENT, '').replace(AS_ATTRIBUTE, '').replace(/\s+/g, ' ').trim();
}

const informationOf = (pdf: PDF): PdfDict | null => {
  const named = pdf.context.info.trailer.get('Info');
  const held = named instanceof PdfRef ? pdf.getObject(named) : named;
  return held instanceof PdfDict ? held : null;
};

/** Whether the information and the metadata say what they said, but for the save's own; each explained where so. */
export function sameButDates({ before, now, moved, explain }: LaterJudging): boolean {
  const information = now.context.info.trailer.get('Info');
  const said = changedKeys(informationOf(before), informationOf(now));
  if (said.some((key) => !SAVE_KEYS.includes(key))) return false;
  const old = before.context.info.trailer.get('Info');
  for (const each of [information, old]) if (each instanceof PdfRef) explain(each.objectNumber);
  const metadata = now.getCatalog().get('Metadata');
  const was = before.getCatalog().get('Metadata');
  const touched = metadata instanceof PdfRef && moved.has(metadata.objectNumber);
  if (!touched && same(was, metadata)) return true;
  let agree: boolean;
  try {
    const [old, next] = [metadataSaid(before), metadataSaid(now)];
    agree = old !== null && old === next;
  } catch {
    // Metadata packed in a way that can't be undone counts as changed.
    agree = false;
  }
  if (!agree) return false;
  if (metadata instanceof PdfRef) explain(metadata.objectNumber);
  if (was instanceof PdfRef) explain(was.objectNumber);
  return true;
}
