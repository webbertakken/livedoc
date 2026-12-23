import type { Page } from '@playwright/test';

// The sheet engine's answers, held on their way from its Web Worker to the page (docs/specs/029-sheets/formulas.md
// "Recalculation"): while they are held the engine is still at work as far as the page can tell, for as long as a
// spec needs, however fast or busy the machine is. An engine that answers without its Worker is never held.

type EngineHold = { holding: boolean; answers: (() => void)[] };
type HoldWindow = { __sheetEngineHold: EngineHold };

/** The mark the page leaves in the browser's trace in each task that takes in an answer. */
export const ENGINE_ANSWER_MARK = 'sheet-engine-answer';

/** Lets a spec hold the engine's answers; installed before the page loads, holding nothing yet. */
export async function installEngineHold(page: Page): Promise<void> {
  await page.addInitScript((mark) => {
    const hold: EngineHold = { holding: false, answers: [] };
    (window as unknown as HoldWindow).__sheetEngineHold = hold;
    const listen = Worker.prototype.addEventListener;
    Worker.prototype.addEventListener = function (
      this: Worker,
      type: string,
      listener: EventListenerOrEventListenerObject,
      options?: boolean | AddEventListenerOptions,
    ) {
      if (type !== 'message' || typeof listener !== 'function')
        return listen.call(this, type, listener, options);
      const heldBack = (event: Event) => {
        const { data } = event as MessageEvent<{ scope?: unknown; out?: unknown } | null>;
        const fromEngine = typeof data === 'object' && data !== null && 'out' in data;
        if (!fromEngine) {
          listener.call(this, event);
          return;
        }
        const takeIn = () => {
          performance.mark(mark);
          listener.call(this, event);
        };
        if (hold.holding) hold.answers.push(takeIn);
        else takeIn();
      };
      return listen.call(this, type, heldBack, options);
    };
  }, ENGINE_ANSWER_MARK);
}

/** From now on the engine's answers wait. */
export async function holdEngineAnswers(page: Page): Promise<void> {
  await page.evaluate(() => {
    (window as unknown as HoldWindow).__sheetEngineHold.holding = true;
  });
}

/** How many answers wait. */
export async function heldEngineAnswers(page: Page): Promise<number> {
  return page.evaluate(() => (window as unknown as HoldWindow).__sheetEngineHold.answers.length);
}

/** Hands over what waits, in order and each in a task of its own as the Worker's messages come, then holds no more. */
export async function releaseEngineAnswers(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((released) => {
        const hold = (window as unknown as HoldWindow).__sheetEngineHold;
        const { port1, port2 } = new MessageChannel();
        port1.onmessage = () => {
          const answer = hold.answers.shift();
          if (answer) {
            answer();
            port2.postMessage(null);
            return;
          }
          hold.holding = false;
          port1.close();
          released();
        };
        port2.postMessage(null);
      }),
  );
}
