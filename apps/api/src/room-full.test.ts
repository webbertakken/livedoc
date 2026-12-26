import { describe, expect, it, vi } from 'vitest';
import { ROOM_FULL_CLOSE } from '@livedoc/api-schema';
import { answerToUpgrade, roomFullAnswer } from './room-full';

// docs/specs/015-api/api.md "A room holds at most 100 connections".

describe("a room's answer to an upgrade", () => {
  const closed = new Response('closed');
  const close = vi.fn(() => closed);

  it('of a full room becomes a socket the worker closes with the code a browser can read', () => {
    expect(answerToUpgrade(roomFullAnswer(), close)).toBe(closed);
    expect(close).toHaveBeenCalledWith(ROOM_FULL_CLOSE, 'room-full');
  });

  it('of any other room is handed on as it is', () => {
    close.mockClear();
    const answer = new Response('a socket');
    expect(answerToUpgrade(answer, close)).toBe(answer);
    expect(close).not.toHaveBeenCalled();
  });
});
