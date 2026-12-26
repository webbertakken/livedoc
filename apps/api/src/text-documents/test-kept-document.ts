// A text document as its room stores it that shows no word of its own: what LiveDoc keeps of a file without drawing it.
import { TextDocument, TextDocumentState } from '@livedoc/text-documents';

/** One update holding a page with a content control on it and nothing else. */
export const keptContentControl = (): Uint8Array =>
  TextDocumentState.fromDocument({
    ...TextDocument.blank({ format: 'ooxml' }),
    body: [
      {
        type: 'kept',
        name: 'sdt',
        xml: { xml: '<w:sdt><w:sdtContent/></w:sdt>', ns: {} },
      },
    ],
  });
