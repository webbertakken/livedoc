// The PDF reader as a Worker of its own (docs/specs/035-pdf-documents/performance.md "Where the engine runs"): what a
// file does to the engine, it does here, away from every request and room of the api. It holds object storage and
// nothing else, and no address leads to it: the api asks it over a binding.
import { WorkerEntrypoint } from 'cloudflare:workers';
import type { PdfReader } from './pdf-reader';
import { readHere } from './read-here';

type Asked<K extends keyof PdfReader> = Parameters<PdfReader[K]>;

export default class PdfReaderWorker
  extends WorkerEntrypoint<{ readonly FILES: R2Bucket }>
  implements PdfReader
{
  private readonly reader = readHere(this.env);

  text(...asked: Asked<'text'>) {
    return this.reader.text(...asked);
  }
  view(...asked: Asked<'view'>) {
    return this.reader.view(...asked);
  }
  page(...asked: Asked<'page'>) {
    return this.reader.page(...asked);
  }
  changeset(...asked: Asked<'changeset'>) {
    return this.reader.changeset(...asked);
  }
  pages(...asked: Asked<'pages'>) {
    return this.reader.pages(...asked);
  }
  signature(...asked: Asked<'signature'>) {
    return this.reader.signature(...asked);
  }
  // A Worker answers requests; nobody is bound to ask this one for a page.
  override fetch(): Response {
    return new Response(null, { status: 404 });
  }
}
