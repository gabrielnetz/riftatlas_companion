import { describe, expect, it } from 'vitest';
import type { GameRecord } from '../replay/game-record';
import { sideboardChanges } from './sideboarding';

const mainDeck = (counts: Record<string, number>) => ({
  mainDeck: Object.entries(counts).map(([cardCode, count]) => ({ cardCode, name: cardCode, count })),
});

function game(won: boolean, played: Record<string, number>): GameRecord {
  return { won, me: { registeredDeck: mainDeck({ A: 3, B: 2 }), deck: mainDeck(played) } } as unknown as GameRecord;
}

describe('sideboardChanges', () => {
  it('tallies each change from the registered main deck over the games that made it', () => {
    const games = [
      game(true, { A: 2, B: 2, S: 1 }),
      game(false, { A: 2, B: 2, S: 1 }),
      game(true, { A: 3, B: 1, S: 1 }),
      game(false, { A: 3, B: 2 }),
    ];

    expect(sideboardChanges(games)).toEqual([
      { cardCode: 'S', copies: 1, games: { wins: 2, games: 3 } },
      { cardCode: 'A', copies: -1, games: { wins: 1, games: 2 } },
      { cardCode: 'B', copies: -1, games: { wins: 1, games: 1 } },
    ]);
  });

  it('keeps different numbers of copies of one card apart', () => {
    const changes = sideboardChanges([game(true, { A: 3, B: 0, S: 2 }), game(true, { A: 3, B: 1, S: 1 })]);

    expect(changes.map(({ cardCode, copies }) => `${cardCode} ${copies}`)).toEqual(['S 2', 'S 1', 'B -1', 'B -2']);
  });
});
