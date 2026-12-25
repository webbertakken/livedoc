// What a paused payer is answered (docs/specs/016-platform/written-rows.md "What a person reads").
import { WRITES_PAUSED_UNTIL_HEADER } from '@livedoc/api-schema';
import { json } from '../responses';

export function writesPaused(until: number): Response {
  const seconds = Math.max(1, Math.ceil((until - Date.now()) / 1000));
  return json(
    {
      error: 'writes_paused',
      message:
        `This account or network has made very many changes today. Changes can be saved again at ` +
        `${new Date(until).toISOString()}. Reading, exporting and deleting still work.`,
      until,
    },
    {
      status: 429,
      headers: { 'Retry-After': String(seconds), [WRITES_PAUSED_UNTIL_HEADER]: String(until) },
    },
  );
}
