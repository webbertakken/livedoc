// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { eventExplanation } from './event-explanation';
import { ExplainContext, loadExplain } from './explanation-context';
import { MetricCard } from './MetricCard';
import type { Metric } from './metric-series';

// Every metric says what someone did (docs/specs/017-telemetry/telemetry.md): the sentences are loaded beside the
// summary, off the page's first load, and a card shows its event's sentence once they are in, none before.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
});

const METRIC: Metric = { category: 'Element', action: 'Added', type: 'Annotation', title: 'Notes' };
const SENTENCE = eventExplanation('Element', 'Added', 'Annotation');

function card(explain: typeof eventExplanation | null): string {
  const host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  act(() =>
    root!.render(
      <ExplainContext value={explain}>
        <MetricCard
          metric={METRIC}
          count={3}
          series={undefined}
          days={undefined}
          highlightFromIndex={null}
          previous={null}
          against={null}
        />
      </ExplainContext>,
    ),
  );
  return host.textContent ?? '';
}

describe('the sentence catalogue', () => {
  it('loads as the lookup the cards read', async () => {
    const explain = await loadExplain();
    expect(explain('Element', 'Added', 'Annotation')).toBe(SENTENCE);
  });

  it('gives a card its event’s sentence once loaded', () => {
    expect(card(eventExplanation)).toContain(SENTENCE);
  });

  it('leaves a card without a sentence before it is loaded', () => {
    const text = card(null);
    expect(text).toContain('Notes');
    expect(text).not.toContain(SENTENCE);
  });

  it('keeps a curated blurb either way', () => {
    const host = document.body.appendChild(document.createElement('div'));
    root = createRoot(host);
    act(() =>
      root!.render(
        <MetricCard
          metric={{ ...METRIC, blurb: 'Notes added to a board.' }}
          count={3}
          series={undefined}
          days={undefined}
          highlightFromIndex={null}
          previous={null}
          against={null}
        />,
      ),
    );
    expect(host.textContent).toContain('Notes added to a board.');
  });
});
