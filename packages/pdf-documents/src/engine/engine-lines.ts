// What the engine says of an answer on its way out (docs/specs/035-pdf-documents/security.md "The boundary";
// dark-pages.md "Telemetry and observability"): the values held back in reading it, once a call, and how long a page's
// dark step took, the first and then one in DARK_PAGES_LOG_EVERY; a failed step always.
import type { PdfEngineLog } from '../engine-contract';
import { DARK_PAGES_LOG_EVERY } from '../limits';
import type { PdfReader } from './reader';

export function engineLines(log: PdfEngineLog) {
  let darkSteps = 0;
  return {
    said: <T>(reader: PdfReader, answer: T): T => {
      for (const [what, count] of reader.takeClamped())
        log(`[pdf] value-clamped what=${what} count=${count}`);
      return answer;
    },
    stepped: <T>(drawer: PdfReader, drawn: T): T => {
      for (const line of drawer.takePaginationLines()) log(line);
      const step = drawer.takeDarkStep();
      if (step && 'failed' in step) log('[pdf] dark-pages step-failed');
      else if (step && darkSteps++ % DARK_PAGES_LOG_EVERY === 0)
        log(`[pdf] dark-pages step ms=${Math.round(step.ms)} pictures=${step.pictures}`);
      return drawn;
    },
  };
}
