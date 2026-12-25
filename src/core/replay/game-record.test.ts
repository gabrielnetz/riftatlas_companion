import { describe, expect, it } from 'vitest';
import type { LiveCard } from '../live/game-state';
import { storedReplays } from '../test-samples';
import { deckKey, replayGame, settleMatches, type Replay, type ReplayGame } from './game-record';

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

describe('replayGame', () => {
  it('records a finished game from the viewer side', () => {
    expect(replayGame(replay({ winnerPlayerIds: ['me'], reason: 'concession' }))).toEqual({
      gameKey: 'ABCDE:100:2:200',
      matchKey: 'ABCDE:100',
      roomCode: 'ABCDE',
      gameNumber: 2,
      matchFormat: 'bo3',
      startedAt: 200,
      endedAt: 300,
      turns: 7,
      wentFirst: false,
      outcome: { won: true, endReason: 'concession' },
      seriesStartedAt: 100,
      winsBefore: {},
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
    const record = replayGame(replay({ winnerPlayerIds: ['me'], reason: 'score' }, registered))!;

    expect(record.me).toMatchObject({ registeredDeck: registered, deck: sections, deckKey: deckKey(registered) });
  });

  it('keeps a Bo3 game without an outcome, and skips a Bo1 one', () => {
    expect(replayGame(replay())).toMatchObject({ outcome: null });
    const bo1 = replay();
    bo1.frames[0]!.state.matchFormat = 'bo1';
    expect(replayGame(bo1)).toBeNull();
  });
});

describe('settleMatches', () => {
  // Game n of a Bo3 whose first room opened at 100, each game in a new room.
  function seriesGame(gameNumber: number, winsBefore: Record<string, number>, outcome: ReplayGame['outcome'], [myScore, theirScore] = [5, 6]) {
    const roomCreatedAt = 100 + 10 * (gameNumber - 1);
    return {
      gameKey: `ROOM${gameNumber}:${roomCreatedAt}:${gameNumber}:${roomCreatedAt + 1}`,
      matchKey: `ROOM${gameNumber}:${roomCreatedAt}`,
      gameNumber,
      matchFormat: 'bo3',
      seriesStartedAt: 100,
      winsBefore,
      outcome,
      me: { playerId: 'me', score: myScore },
      opponent: { playerId: 'opp', score: theirScore },
    } as ReplayGame;
  }
  const results = (games: ReplayGame[]) =>
    settleMatches(games).map(({ gameNumber, matchKey, won, endReason }) => ({ gameNumber, matchKey, won, endReason }));

  it("settles each game from the next game's win counts, under the first game's match", () => {
    const games = [
      seriesGame(1, {}, null, [5, 6]),
      seriesGame(2, { me: 1, opp: 0 }, null, [7, 8]),
      seriesGame(3, { me: 1, opp: 1 }, { won: true, endReason: 'concession' }),
    ];
    expect(results(games)).toEqual([
      { gameNumber: 1, matchKey: 'ROOM1:100', won: true, endReason: 'concession' },
      { gameNumber: 2, matchKey: 'ROOM1:100', won: false, endReason: 'score' },
      { gameNumber: 3, matchKey: 'ROOM1:100', won: true, endReason: 'concession' },
    ]);
    expect(settleMatches(games)[0]).not.toHaveProperty('winsBefore');
  });

  it('leaves out a game whose next game is not stored', () => {
    const games = [seriesGame(1, {}, null), seriesGame(3, { me: 1, opp: 1 }, { won: false, endReason: 'score' })];
    expect(results(games)).toEqual([{ gameNumber: 3, matchKey: 'ROOM1:100', won: false, endReason: 'score' }]);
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

describe.skipIf(replays.length === 0)('replayGame on stored replays', () => {
  const recordOf = (room: string) => replayGame(replays.find(({ name }) => name.includes(`-${room}-`))!.replay);

  it('reads results, legends, battlefields and turn order', () => {
    expect(recordOf('QC6YM')).toMatchObject({
      outcome: { won: true, endReason: 'score' },
      turns: 16,
      wentFirst: false,
      me: { legend: 'VEN-155', battlefield: 'OGN-298', score: 8 },
      opponent: { legend: 'OGS-019', battlefield: 'UNL-207', score: 7 },
    });
    expect(recordOf('5TA7T')).toMatchObject({ outcome: { won: false, endReason: 'score' }, turns: 6, opponent: { score: 8 } });
    expect(recordOf('DX7CQ')).toMatchObject({ outcome: { won: false, endReason: 'concession' }, turns: 3 });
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
