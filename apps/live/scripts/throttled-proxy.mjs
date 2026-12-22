// A slow network between a browser and a local stack (docs/specs/035-pdf-documents/performance.md "How it is
// measured"): a TCP proxy whose one link every connection shares, so a page's scripts, a worker's fetches and a
// WebSocket all compete for it as they do on a phone. The browser's own throttle covers only what the page itself asks
// for, never what its workers fetch. Plain node builtins; used by the measuring scripts, never by the app.
import { connect, createServer } from 'node:net';

/** The links measured: what comes down each second, and the round trip every request pays. */
export const NETWORKS = {
  none: { bytesPerSecond: Infinity, roundTripMs: 0 },
  'fast-4g': { bytesPerSecond: 9_000_000 / 8, roundTripMs: 60 },
  'slow-4g': { bytesPerSecond: 1_600_000 / 8, roundTripMs: 150 },
};

/** The most one connection sends before another has its turn on the link. */
const TURN_BYTES = 8 * 1024;

/**
 * Starts the proxy in front of `target` (a base URL) on a port of its own, on no throttle; `use` puts another of
 * NETWORKS on the link from then on.
 */
export async function throttledProxy(target) {
  const upstream = new URL(target);
  let network = NETWORKS.none;
  // The link: when it is next free. Every chunk of every connection takes its turn on it.
  let freeAt = 0;
  const turnOver = (bytes) => {
    const now = performance.now();
    freeAt = Math.max(freeAt, now) + (bytes / network.bytesPerSecond) * 1000;
    return freeAt - now;
  };
  const later = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // What the browser asks waits a whole round trip on its way in; the answers then take only the link's time.
  const ask = async (from, to) => {
    for await (const chunk of from) {
      if (network.roundTripMs > 0) await later(network.roundTripMs);
      if (!to.write(chunk)) await new Promise((resolve) => to.once('drain', resolve));
    }
    to.end();
  };
  const answer = async (from, to) => {
    for await (const chunk of from) {
      for (let at = 0; at < chunk.length; at += TURN_BYTES) {
        const turn = chunk.subarray(at, at + TURN_BYTES);
        const wait = turnOver(turn.length);
        if (wait > 1) await later(wait);
        if (!to.write(turn)) await new Promise((resolve) => to.once('drain', resolve));
      }
    }
    to.end();
  };

  const server = createServer((browser) => {
    const stack = connect(Number(upstream.port), upstream.hostname);
    const gone = () => {
      browser.destroy();
      stack.destroy();
    };
    browser.on('error', gone);
    stack.on('error', gone);
    ask(browser, stack).catch(gone);
    answer(stack, browser).catch(gone);
  });
  await new Promise((resolve) => server.listen(0, 'localhost', resolve));
  return {
    base: `http://localhost:${server.address().port}`,
    use: (name) => {
      network = NETWORKS[name];
      if (!network) throw new Error(`No network ${name}: ${Object.keys(NETWORKS).join(', ')}.`);
    },
    close: () => server.close(),
  };
}
