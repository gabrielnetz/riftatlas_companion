import { describe, expect, it } from 'vitest';
import type { GameRecord } from '../replay/game-record';
import { linkNotes } from './link-notes';
import type { GameNote } from './note';

const game = (gameKey: string, roomCode: string, endedAt: number) => ({ gameKey, roomCode, endedAt }) as GameRecord;
const note = (roomCode: string | null, createdAt: number): GameNote => ({
  roomCode,
  createdAt,
  phase: null,
  turnNumber: null,
  sequence: null,
  label: null,
  text: `note at ${createdAt}`,
});

describe('linkNotes', () => {
  it('gives a note to the first game in its room that ended after it, or the last one', () => {
    const games = [game('g2', 'ROOM1', 200), game('g1', 'ROOM1', 100), game('other', 'ROOM2', 150)];
    const duringG1 = note('ROOM1', 50);
    const duringG2 = note('ROOM1', 150);
    const afterMatch = note('ROOM1', 250);

    const { byGame, unlinked } = linkNotes(games, [duringG1, duringG2, afterMatch]);

    expect(byGame.get('g1')).toEqual([duringG1]);
    expect(byGame.get('g2')).toEqual([duringG2, afterMatch]);
    expect(unlinked).toEqual([]);
  });

  it('leaves notes outside a recorded game unlinked', () => {
    const outsideGame = note(null, 10);
    const unrecordedRoom = note('ROOM9', 10);

    expect(linkNotes([game('g1', 'ROOM1', 100)], [outsideGame, unrecordedRoom]).unlinked).toEqual([
      outsideGame,
      unrecordedRoom,
    ]);
  });
});
