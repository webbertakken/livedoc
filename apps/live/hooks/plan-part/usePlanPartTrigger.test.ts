import type { Tab } from '@livedoc/document';
import { describe, expect, it } from 'vitest';
import { planPartTrigger } from './usePlanPartTrigger';

const tab = (opensIn?: 'plan' | 'diagram'): Tab => ({
  id: 't',
  name: 'T',
  elements: [],
  ...(opensIn ? { opensIn } : {}),
});

describe('planPartTrigger', () => {
  it('wants the part for a Plan tab anywhere in the document', () => {
    expect(planPartTrigger([tab(), tab('plan')], false)).toBe('plan-tab');
  });

  it('wants the part for Plan content', () => {
    expect(planPartTrigger([tab()], true)).toBe('plan-content');
  });

  it('wants nothing for a document without Plan', () => {
    expect(planPartTrigger([tab(), tab('diagram')], false)).toBeNull();
  });
});
