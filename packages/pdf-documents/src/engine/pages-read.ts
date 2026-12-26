// Long work over a file's pages says it goes on (docs/specs/035-pdf-documents/opening.md "Limits"): the page ends a
// worker that is silent too long, so a line is logged every so often, and only as another page is done: work that hangs
// on one page stays silent.
import type { PdfEngineLog } from '../engine-contract';
import { PDF_ENGINE_PROGRESS_MS } from '../limits';

export class PagesRead {
  readonly #log: PdfEngineLog;
  readonly #work: string;
  readonly #now: () => number;
  #pages = 0;
  #said: number;

  constructor(log: PdfEngineLog, work: string, now: () => number = () => performance.now()) {
    this.#log = log;
    this.#work = work;
    this.#now = now;
    this.#said = now();
  }

  /** Another page is done. */
  readonly next = (): void => {
    this.#pages += 1;
    const now = this.#now();
    if (now - this.#said < PDF_ENGINE_PROGRESS_MS) return;
    this.#said = now;
    this.#log(`[pdf] still-working work=${this.#work} pages=${this.#pages}`);
  };
}
