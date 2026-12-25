// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { GENERATED_LABEL, GeneratedPill, isGenerated } from './GeneratedPill';

afterEach(cleanup);

describe('isGenerated', () => {
  it('reads the AI assistant, the MCP server and the CLI as Generated; none as a person', () => {
    expect(isGenerated({ source: 'mcp' })).toBe(true);
    expect(isGenerated({ source: 'ai' })).toBe(true);
    expect(isGenerated({ source: 'cli' })).toBe(true);
    expect(isGenerated({ source: null })).toBe(false);
    expect(isGenerated({})).toBe(false);
  });
});

describe('GeneratedPill', () => {
  it('says it in words, not colour alone', () => {
    render(<GeneratedPill />);
    expect(screen.getByText(GENERATED_LABEL)).toBeTruthy();
  });
});
