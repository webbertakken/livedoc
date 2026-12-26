import { describe, expect, it } from 'vitest';
import {
  ROWS_PER_CHANGE,
  ROWS_PER_OBJECT,
  rowsToKeep,
  weighJson,
  weighLength,
  weighSheetCopy,
  weighValue,
} from './weigh';
import { weighRequest } from './weigh-request';

// docs/specs/016-platform/written-rows.md "Weighing".

const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
const cells = (count: number) => ({
  write: { cells: Array.from({ length: count }, (_, i) => ({ r: `r${i}`, c: 'c' })) },
});

describe('weighing a change', () => {
  it('counts every object the body brings, and its length', () => {
    const body = bytes(cells(5_000));
    expect(weighJson(body)).toBe(
      ROWS_PER_CHANGE + 5_002 * ROWS_PER_OBJECT + rowsToKeep(body.length),
    );
  });

  it('counts no brace inside a text, whatever is escaped before it', () => {
    const texts = { a: '{{{{', b: 'say \\"{\\"', c: 'ends in \\\\', d: { e: '}{' } };
    expect(weighJson(bytes(texts))).toBe(ROWS_PER_CHANGE + 2 * ROWS_PER_OBJECT + 1);
  });

  it('weighs a short body by its length, never too light', () => {
    const body = bytes(cells(100));
    expect(weighLength(body.length)).toBeGreaterThanOrEqual(weighJson(body) - ROWS_PER_OBJECT * 2);
  });

  it('weighs a value by its objects, its texts and its bytes', () => {
    const objects = ROWS_PER_CHANGE + 302 * ROWS_PER_OBJECT;
    expect(weighValue(cells(300))).toBe(objects + rowsToKeep(300 * 'r1c'.length + 490));
    const heavy = { ...cells(300), text: 'x'.repeat(100_000), blob: new Uint8Array(300_000) };
    expect(weighValue(heavy) - weighValue(cells(300))).toBe(rowsToKeep(400_000));
  });

  it('weighs a sheet that is copied by its cells and what they hold', () => {
    expect(weighSheetCopy({ cellCount: 1_000, cellBytes: 0 })).toBe(2_000);
    expect(weighSheetCopy({ cellCount: 1_000, cellBytes: 4_000_000 })).toBe(
      2_000 + rowsToKeep(4_000_000),
    );
  });

  it('weighs a tab as the one row it is kept in, whatever is drawn on it', async () => {
    const body = JSON.stringify(cells(5_000));
    const asked = new Request('https://docs.test/api/documents/d/tabs/t', { method: 'PUT', body });
    expect((await weighRequest(asked)).rows).toBe(ROWS_PER_CHANGE);
  });

  it('hands on a long body it read', async () => {
    const text = JSON.stringify(cells(1_000));
    const headers = { 'Content-Type': 'application/json', 'Content-Length': String(text.length) };
    const asked = new Request('https://docs.test/x', { method: 'POST', headers, body: text });

    const weighed = await weighRequest(asked);

    expect(weighed.rows).toBe(ROWS_PER_CHANGE + 1_002 * ROWS_PER_OBJECT + rowsToKeep(text.length));
    expect(await weighed.request.text()).toBe(text);
  });

  it('leaves bytes that are no JSON unread', async () => {
    const headers = { 'Content-Type': 'application/octet-stream' };
    const body = new Uint8Array(100_000).fill(123);
    const asked = new Request('https://docs.test/x', { method: 'POST', headers, body });

    const weighed = await weighRequest(asked);

    expect(weighed).toEqual({ request: asked, rows: ROWS_PER_CHANGE });
    expect(asked.bodyUsed).toBe(false);
  });
});
