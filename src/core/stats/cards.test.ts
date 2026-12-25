import { describe, expect, it } from 'vitest';
import type { CardInGame } from '../replay/card-timeline';
import type { GameRecord } from '../replay/game-record';
import { cardStats, mulliganTallies } from './cards';

const copy = (cardCode: string, fields: Partial<CardInGame>): CardInGame => ({
  cardCode,
  dealt: false,
  mulliganed: false,
  inHandFrom: null,
  playedOn: null,
  ...fields,
});

function game(won: boolean, list: string[], cards: CardInGame[]): GameRecord {
  return { won, me: { deck: { mainDeck: list.map((cardCode) => ({ cardCode, name: cardCode, count: 3 })) }, cards } } as unknown as GameRecord;
}

const none = { wins: 0, games: 0 };
const games = [
  game(true, ['A', 'B'], [
    copy('A', { dealt: true, inHandFrom: 0, playedOn: 2 }),
    copy('A', { inHandFrom: 3, playedOn: 3 }),
    copy('B', { dealt: true, mulliganed: true }),
  ]),
  game(false, ['A', 'B'], [copy('A', { inHandFrom: 2 })]),
  game(true, ['A', 'B'], [copy('B', { inHandFrom: 1, playedOn: 4 })]),
  // A list without A; B played before the first own turn.
  game(false, ['B'], [copy('B', { dealt: true, inHandFrom: 0, playedOn: 0 })]),
];

describe('cardStats', () => {
  const [a, b] = cardStats(games);

  it('tallies the games by where the card was, over the lists that had it', () => {
    expect(a).toMatchObject({
      cardCode: 'A',
      games: 3,
      openingHand: { wins: 1, games: 1 },
      drawn: { wins: 1, games: 2 },
      inHand: { wins: 1, games: 2 },
      played: { wins: 1, games: 1 },
      notSeen: { wins: 1, games: 1 },
      dealt: 1,
      kept: { wins: 1, games: 1 },
      mulliganed: none,
      twoOrMoreInHand: { wins: 1, games: 1 },
      byTurnPlayed: [none, { wins: 1, games: 1 }, none, none, none],
    });
    expect(b).toMatchObject({
      cardCode: 'B',
      games: 4,
      openingHand: { wins: 0, games: 1 },
      inHand: { wins: 1, games: 2 },
      played: { wins: 1, games: 2 },
      notSeen: { wins: 0, games: 1 },
      dealt: 2,
      kept: { wins: 0, games: 1 },
      mulliganed: { wins: 1, games: 1 },
      byTurnPlayed: [{ wins: 0, games: 1 }, none, none, { wins: 1, games: 1 }, none],
    });
  });

  it('averages turns over the copies that reached the hand', () => {
    expect(a).toMatchObject({ averageTurnPlayed: 2.5, averageTurnsHeld: 0.5, unplayedShare: 1 / 3 });
    expect(b).toMatchObject({ averageTurnPlayed: 2, averageTurnsHeld: 1.5, unplayedShare: 0 });
  });
});

describe('mulliganTallies', () => {
  it('tallies games by cards mulliganed', () => {
    expect(mulliganTallies(games)).toEqual([{ wins: 1, games: 3 }, { wins: 1, games: 1 }, none]);
  });
});
