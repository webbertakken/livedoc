// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import {
  hasPendingCompanionSpreadsheet,
  markPendingCompanionSpreadsheet,
  takePendingCompanionSpreadsheet,
} from './pending-companion-spreadsheet';

// docs/specs/029-sheets/templates.md "A companion template in the editor and New Document": the ask waits with the
// drawing's tab, for this browser tab only, and the first open takes it.

afterEach(() => sessionStorage.clear());

describe('pending companion spreadsheet', () => {
  it('holds the template for its tab until it is taken, once', () => {
    markPendingCompanionSpreadsheet('t1', 'threat-model');
    expect(hasPendingCompanionSpreadsheet('t1')).toBe(true);
    expect(hasPendingCompanionSpreadsheet('t2')).toBe(false);
    expect(takePendingCompanionSpreadsheet('t1')).toBe('threat-model');
    expect(takePendingCompanionSpreadsheet('t1')).toBeNull();
  });

  it('survives the page load /new hands over with, apart from a form start', () => {
    sessionStorage.setItem('livedoc:pending-companion-spreadsheet:t3', 'metric-tree');
    sessionStorage.setItem('livedoc:pending-form-start:t3', 'rsvp');
    expect(takePendingCompanionSpreadsheet('t3')).toBe('metric-tree');
    expect(sessionStorage.getItem('livedoc:pending-form-start:t3')).toBe('rsvp');
  });
});
