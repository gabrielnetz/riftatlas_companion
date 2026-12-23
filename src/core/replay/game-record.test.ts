import { describe, expect, it } from 'vitest';
import type { LiveCard } from '../live/game-state';
import { storedReplays } from '../test-samples';
import { deckKey, gameRecord, type Replay } from './game-record';

const legend = (cardCode: string, ownerPlayerId: string): LiveCard => ({
  id: `legend-${ownerPlayerId}`,
  cardCode,
  name: cardCode,
  isPlaceholder: false,
  source: 'legend',
  ownerPlayerId,
});
const sections = { legend: [{ cardCode: 'VEN-155', name: 'Legend', count: 1 }], mainDeck: [{ cardCode: 'A', name: 'A', count: 3 }] };

function replay(gameOutcome?: { winnerPlayerIds: string[]; reason: string }, registered?: typeof sections): Replay {
  const state = {
    chainEntries: [],
    matchFormat: 'bo3',
    turnNumber: 7,
    firstPlayerId: 'opp',
    gameOutcome,
    players: [
      { id: 'opp', board: { legend: [legend('OGS-019', 'opp')], score: 4 }, selectedBattlefieldCardCode: 'UNL-207' },
      {
        id: 'me',
        deck: { sections },
        ...(registered && { registeredDeck: { sections: registered } }),
        board: { legend: [legend('VEN-155', 'me')], score: 6 },
        selectedBattlefieldCardCode: 'OGN-298',
      },
    ],
  };
  return { replayId: 'ABCDE:100:2:200', viewerPlayerId: 'me', completedAt: 300, frames: [{ sequence: 9, actionType: 'concession', state }] };
}

describe('gameRecord', () => {
  it('records a finished game from the viewer side', () => {
    expect(gameRecord(replay({ winnerPlayerIds: ['me'], reason: 'concession' }))).toEqual({
      gameKey: 'ABCDE:100:2:200',
      matchKey: 'ABCDE:100',
      roomCode: 'ABCDE',
      gameNumber: 2,
      matchFormat: 'bo3',
      startedAt: 200,
      endedAt: 300,
      turns: 7,
      wentFirst: false,
      won: true,
      endReason: 'concession',
      me: {
        playerId: 'me',
        legend: 'VEN-155',
        battlefield: 'OGN-298',
        score: 6,
        registeredDeck: sections,
        deck: sections,
        deckKey: deckKey(sections),
        cards: [],
      },
      opponent: { playerId: 'opp', legend: 'OGS-019', battlefield: 'UNL-207', score: 4 },
    });
  });

  it('names the list by its registered deck, not the sideboarded one', () => {
    const registered = { ...sections, mainDeck: [{ cardCode: 'A', name: 'A', count: 2 }, { cardCode: 'B', name: 'B', count: 1 }] };
    const record = gameRecord(replay({ winnerPlayerIds: ['me'], reason: 'score' }, registered))!;

    expect(record.me).toMatchObject({ registeredDeck: registered, deck: sections, deckKey: deckKey(registered) });
  });

  it('skips a game without an outcome', () => {
    expect(gameRecord(replay())).toBeNull();
  });
});

describe('deckKey', () => {
  it('ignores card order but not counts', () => {
    const a = { name: 'A', cardCode: 'A' };
    const b = { name: 'B', cardCode: 'B' };
    const key = deckKey({ mainDeck: [{ ...a, count: 3 }, { ...b, count: 2 }] });
    expect(deckKey({ mainDeck: [{ ...b, count: 2 }, { ...a, count: 3 }] })).toBe(key);
    expect(deckKey({ mainDeck: [{ ...a, count: 2 }, { ...b, count: 3 }] })).not.toBe(key);
  });
});

const replays = storedReplays();

describe.skipIf(replays.length === 0)('gameRecord on stored replays', () => {
  const recordOf = (room: string) => gameRecord(replays.find(({ name }) => name.includes(`-${room}-`))!.replay);

  it('reads results, legends, battlefields and turn order', () => {
    expect(recordOf('QC6YM')).toMatchObject({
      won: true,
      endReason: 'score',
      turns: 16,
      wentFirst: false,
      me: { legend: 'VEN-155', battlefield: 'OGN-298', score: 8 },
      opponent: { legend: 'OGS-019', battlefield: 'UNL-207', score: 7 },
    });
    expect(recordOf('5TA7T')).toMatchObject({ won: false, endReason: 'score', turns: 6, opponent: { score: 8 } });
    expect(recordOf('DX7CQ')).toMatchObject({ won: false, endReason: 'concession', turns: 3 });
  });

  it('keeps the registered list of a sideboarded game', () => {
    const mainDeckCounts = (deck: Record<string, { name: string; count: number }[]>) =>
      Object.fromEntries(deck.mainDeck!.map(({ name, count }) => [name, count]));
    const { registeredDeck, deck } = recordOf('LL7QV')!.me;

    expect(mainDeckCounts(registeredDeck)).toMatchObject({ 'Up from the Deep': 3, 'Lightning Rush': 3, Soulgorger: 1, 'Vex, Apathetic': 1 });
    expect(mainDeckCounts(deck)).toMatchObject({ 'Up from the Deep': 2, 'Lightning Rush': 2, Soulgorger: 2, 'Vex, Apathetic': 2 });
  });

  it('gives one deck key to games played with the same list', () => {
    expect(recordOf('QC6YM')!.me.deckKey).toBe(recordOf('5TA7T')!.me.deckKey);
  });
});
