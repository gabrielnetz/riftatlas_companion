import { describe, expect, it } from 'vitest';
import type { GameRecord } from '../replay/game-record';
import { groupSessions } from './sessions';

const HOUR = 60 * 60 * 1000;
const game = (gameKey: string, startedAt: number, endedAt: number) => ({ gameKey, startedAt, endedAt }) as GameRecord;

describe('groupSessions', () => {
  it('splits games in play order where the gap between games is over the limit', () => {
    const first = game('first', 0, HOUR);
    const second = game('second', 2 * HOUR, 3 * HOUR);
    const third = game('third', 7 * HOUR, 8 * HOUR);

    expect(groupSessions([third, first, second], 3 * HOUR)).toEqual([[first, second], [third]]);
  });

  it('keeps a game that starts exactly at the limit in the same session', () => {
    const first = game('first', 0, HOUR);
    const second = game('second', 4 * HOUR, 5 * HOUR);

    expect(groupSessions([first, second], 3 * HOUR)).toEqual([[first, second]]);
  });
});
