// Measures Split, the Explorer's default, over a library of real weight (docs/specs/016-platform/web-performance.md
// "Pictures in a list"; seed it with explorer-library-seed.mts): arriving, showing one document after another by
// pointer and by key, scrolling, and going into a folder and back. The main thread is timed by the CPU it used, never
// by the clock, so a busy machine does not make the page look slow. Dark mode, as every capture is.
// With --trace <dir>, each step writes a Chromium trace for scripts/trace-long-tasks.mjs.
// Usage: node explorer-library-measure.mjs <base-url> <seed.json> [--trace <dir>] [--shots <dir>] [--again]
//        --again measures the second visit of one browser, which keeps what the first one drew.
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const [base = 'http://localhost:4002', seedPath = '/tmp/library-seed.json'] = process.argv.slice(2);
const option = (name) => {
  const at = process.argv.indexOf(name);
  return at > 0 ? process.argv[at + 1] : null;
};
const traces = option('--trace');
const shots = option('--shots');
const again = process.argv.includes('--again');
const seed = JSON.parse(readFileSync(seedPath, 'utf8'));
const PRESSES = 10;
const TRACE_CATEGORIES = [
  'devtools.timeline',
  'disabled-by-default-devtools.timeline',
  'disabled-by-default-v8.cpu_profiler',
  'v8.execute',
  'toplevel',
];

const browser = await chromium.launch({ args: ['--mute-audio'] });
const context = await browser.newContext({
  colorScheme: 'dark',
  viewport: { width: 1680, height: 1000 },
});
await context.addInitScript(({ ownerId, ownerSig }) => {
  localStorage.setItem('livedoc:v2:ui-mode', 'dark');
  localStorage.setItem('livedoc:v2:name-confirmed', '1');
  localStorage.setItem('livedoc:v2:self-id', ownerId);
  if (ownerSig) localStorage.setItem('livedoc:v2:self-sig', ownerSig);
  window.__tasks = [];
  window.__events = [];
  window.__shifts = 0;
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) window.__tasks.push(Math.round(e.duration));
  }).observe({ type: 'longtask', buffered: true });
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) if (e.interactionId) window.__events.push(e.duration);
  }).observe({ type: 'event', durationThreshold: 16, buffered: true });
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) if (!e.hadRecentInput) window.__shifts += e.value;
  }).observe({ type: 'layout-shift', buffered: true });
}, seed);

let page;
let cdp;
async function open() {
  page = await context.newPage();
  cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable', { timeDomain: 'threadTicks' });
}
const metrics = async () =>
  Object.fromEntries(
    (await cdp.send('Performance.getMetrics')).metrics.map(({ name, value }) => [name, value]),
  );
/** Until the main thread has been quiet for a second. */
async function quiet() {
  let last = (await metrics()).TaskDuration;
  for (let still = 0; still < 4;) {
    await page.waitForTimeout(250);
    const now = (await metrics()).TaskDuration;
    still = now - last < 0.01 ? still + 1 : 0;
    last = now;
  }
}

const results = [];
async function step(name, run) {
  await page
    .evaluate(() => {
      window.__tasks = [];
      window.__events = [];
      window.__shifts = 0;
    })
    .catch(() => {});
  const slug = name.replace(/\W+/g, '-');
  if (traces)
    await browser.startTracing(page, {
      path: `${traces}/${slug}.json`,
      categories: TRACE_CATEGORIES,
    });
  const before = await metrics();
  const note = await run();
  await quiet();
  const after = await metrics();
  if (traces) await browser.stopTracing();
  const seen = await page.evaluate(() => ({
    tasks: window.__tasks,
    events: window.__events,
    shifts: window.__shifts,
  }));
  const spent = (metric) => Math.round((after[metric] - before[metric]) * 1000);
  results.push({
    step: name,
    'cpu ms': spent('TaskDuration'),
    script: spent('ScriptDuration'),
    layout: spent('LayoutDuration'),
    style: spent('RecalcStyleDuration'),
    'long tasks': seen.tasks.length,
    longest: Math.max(0, ...seen.tasks),
    'slowest press': Math.max(0, ...seen.events),
    shift: Number(seen.shifts.toFixed(4)),
    note: note ?? '',
  });
  if (shots) await page.screenshot({ path: `${shots}/${slug}.png` });
}

const rows = () => page.locator('[data-list] [data-explorer-document]');
/** Each frame's length while `run` goes, for what a scroll feels like. */
async function frames(run) {
  await page.evaluate(() => {
    window.__frames = [];
    let last = performance.now();
    const tick = (now) => {
      window.__frames?.push(now - last);
      last = now;
      if (window.__frames) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await run();
  const lengths = await page.evaluate(() => {
    const all = window.__frames;
    window.__frames = null;
    return all;
  });
  lengths.sort((a, b) => a - b);
  return `${lengths.length} frames, p95 ${Math.round(lengths[Math.floor(lengths.length * 0.95)])} ms, longest ${Math.round(lengths.at(-1))} ms`;
}

await open();
if (again) {
  await page.goto(`${base}/explorer/home`);
  await rows().first().waitFor();
  await quiet();
  await page.waitForTimeout(3000);
  await page.close();
  await open();
}
await step('arrive', async () => {
  await page.goto(`${base}/explorer/home`);
  await rows().first().waitFor();
});
await step('press rows', async () => {
  for (let i = 1; i <= PRESSES; i += 1) {
    await rows()
      .nth(i)
      .click({ position: { x: 300, y: 8 } });
    await page.waitForTimeout(150);
  }
});
await step('arrow down', async () => {
  await rows().nth(1).locator('a').first().focus();
  for (let i = 0; i < PRESSES; i += 1) {
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(150);
  }
});
await step('hover rows', async () => {
  const box = await rows().nth(2).boundingBox();
  for (let i = 0; i < 40; i += 1) {
    await page.mouse.move(box.x + 200, box.y + 10 + ((i * 26) % 400));
    await page.waitForTimeout(30);
  }
});
await step('scroll to the end', async () => {
  const box = await rows().first().boundingBox();
  await page.mouse.move(box.x + 200, 700);
  return frames(async () => {
    for (let i = 0; i < 70; i += 1) {
      await page.mouse.wheel(0, 120);
      await page.waitForTimeout(16);
    }
  });
});
await step('press rows after scrolling', async () => {
  const shown = await rows().evaluateAll((all) =>
    all.flatMap((el, i) => {
      const { top } = el.getBoundingClientRect();
      return top > 330 && top < 900 ? [i] : [];
    }),
  );
  for (const i of shown.slice(0, PRESSES)) {
    await rows()
      .nth(i)
      .click({ position: { x: 300, y: 8 } });
    await page.waitForTimeout(150);
  }
  return `${await rows().count()} rows drawn`;
});
await step('documents', async () => {
  await page.getByRole('treeitem', { name: 'Documents' }).click();
  await page.locator('[data-folder]').first().waitFor();
});
await step('into a folder and back', async () => {
  for (let i = 0; i < 3; i += 1) {
    await page.locator('[data-folder]').nth(i).getByRole('button').first().click();
    await rows().first().waitFor();
    await page.waitForTimeout(200);
    await page.goBack();
    await page.locator('[data-folder]').first().waitFor();
    await page.waitForTimeout(200);
  }
});
console.table(results);
await browser.close();
