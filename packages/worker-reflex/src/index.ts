// What our Workers tell Reflex, our own counter of requests and errors (docs/specs/017-telemetry/reflex.md
// "The Workers"). A Worker logs whatever fails with `console.error`, so what is written there is told as well: a new
// `catch` that logs needs no second line that somebody could forget.

import { AsyncLocalStorage } from 'node:async_hooks';
import { reflexEvent, type TelemetryAction, type TelemetryCategory } from '@livedoc/api-schema';
import { tellReflex } from '@webbertakken/reflex/worker';
import { ROOM, workerWords } from './words';

export { ROOM, SCHEDULE } from './words';

type Work = { readonly path: string; isTold: boolean };

export type WorkerSurroundings = {
  /** The address of our project at Reflex; none on a self-host, a preview or a developer's machine. */
  readonly reflex: string | undefined;
  readonly key: string | undefined;
  /** The commit that is live; none where nobody deployed one. */
  readonly version: string | undefined;
  /** That of `cloudflare:workers`, which goes for a request, a schedule and a Durable Object alike. */
  readonly waitUntil: (promise: Promise<unknown>) => void;
  /** Whether this is an outage of somebody else, that no change of our code repairs. */
  readonly isAnOutage: (thrown: Error) => boolean;
  readonly log: { error: (...said: unknown[]) => void };
};

type DurableMethods = { readonly prototype: object };

/** With this the api says itself that it cannot do it for now, and what is away was logged where it was asked. */
const NOT_FOR_NOW = 503;

/** What the runtime itself calls on a Durable Object, where nobody else catches what is thrown. */
const CALLED_BY_THE_RUNTIME = [
  'fetch',
  'alarm',
  'webSocketMessage',
  'webSocketClose',
  'webSocketError',
];

/** What was logged in words of one kind each: a detail such as `{ error: String(error) }` stands by itself. */
const wordsIn = (said: readonly unknown[]): string[] =>
  said
    .flatMap((one): unknown[] =>
      typeof one === 'object' && one !== null ? Object.values(one) : [one],
    )
    .map((one) => String(one).replace(/^Error: /, ''));

export function tellOfWorker(around: WorkerSurroundings) {
  const { reflex: address, key, version, waitUntil, isAnOutage, log } = around;
  const isTelling = address !== undefined && version !== undefined;
  const works = new AsyncLocalStorage<Work>();
  /** An error is often caught, logged and thrown on, to be logged once more. */
  const heard = new WeakSet<Error>();
  const reflex = tellReflex({
    reflex: address ?? null,
    key: key ?? null,
    version: version ?? null,
    vocabulary: workerWords(),
    waitUntil,
  });

  function tell(thrown: Error): void {
    const work = works.getStore();
    if (work) work.isTold = true;
    if (heard.has(thrown)) return;
    heard.add(thrown);
    // What a room does belongs to no request.
    reflex.error(thrown, work?.path ?? ROOM);
  }

  /** One line of the log: the error in it, or the line itself, with the place in our code that wrote it. */
  function hear(said: readonly unknown[], writer: (...given: never[]) => void): void {
    const thrown = said.find((one) => one instanceof Error);
    if (thrown) {
      if (!isAnOutage(thrown)) tell(thrown);
      return;
    }
    const words = wordsIn(said);
    if (words.some((one) => isAnOutage(new Error(one)))) return;
    const line = new Error(words.join('\n'));
    Error.captureStackTrace(line, writer);
    tell(line);
  }

  function listen(): void {
    const write = log.error.bind(log);
    log.error = function logged(...said: unknown[]): void {
      write(...said);
      hear(said, logged);
    };
  }

  function toldAndThrown(thrown: unknown): never {
    hear([thrown], toldAndThrown);
    throw thrown;
  }

  /** Runs a piece of work of ours, so that what is logged in it is told of this path. */
  const during = <T>(path: string, work: () => T): T =>
    isTelling ? works.run({ path, isTold: false }, work) : work();

  if (isTelling) listen();

  // The list of our events is far too long for a Worker, so the release alone holds it
  // (scripts/hand-over-to-reflex.mjs), and its test holds what a Worker can send to it.
  const tellEvent = reflex.event as (category: string, action: string, type: string) => void;

  return {
    during,

    /** One of our own events that this Worker counts itself (docs/specs/017-telemetry/telemetry.md). */
    event(category: TelemetryCategory, action: TelemetryAction, type?: string | null): void {
      const event = isTelling ? reflexEvent(category, action, type) : null;
      if (event) tellEvent(...event);
    },

    /** Answers a request, and tells that it was answered. The path itself is never told, only its route. */
    async answering(path: string, answer: () => Promise<Response>): Promise<Response> {
      if (!isTelling) return answer();
      const work: Work = { path, isTold: false };
      const response = await works.run(work, answer);
      reflex.answered(path, response.status, work.isTold || response.status === NOT_FOR_NOW);
      return response;
    },

    /** A Durable Object that also tells of what nothing in it caught; the runtime gets it as before. */
    hearing<Room extends DurableMethods>(room: Room): Room {
      if (!isTelling) return room;
      const methods = room.prototype as Record<string, unknown>;
      for (const name of CALLED_BY_THE_RUNTIME) {
        const own = methods[name];
        if (typeof own !== 'function') continue;
        methods[name] = function (this: unknown, ...given: unknown[]): unknown {
          try {
            const done: unknown = Reflect.apply(own, this, given);
            return done instanceof Promise ? done.catch(toldAndThrown) : done;
          } catch (thrown) {
            return toldAndThrown(thrown);
          }
        };
      }
      return room;
    },
  };
}
