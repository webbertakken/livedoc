import { describe, expect, it } from 'vitest';
import { viaOf } from './context';

// docs/specs/013-workspace/timeline.md §1 `via`: an API token is an agent acting for its owner (the MCP server, the
// CLI, a script); a session, a guest and a workbench session are the person's own hands.
describe('viaOf', () => {
  it('is automation for a request that presented an API token', () => {
    expect(viaOf({ token: { id: 'tok_1' } })).toBe('automation');
    expect(viaOf({ token: { id: 'tok_1', readOnly: true } })).toBe('automation');
  });

  it('is the person for a session, a guest or a workbench session', () => {
    expect(viaOf({ token: null })).toBe('person');
    expect(viaOf({})).toBe('person');
  });
});
