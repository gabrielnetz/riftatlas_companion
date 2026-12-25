import { describe, expect, it } from 'vitest';
import type { GameRecord } from '../replay/game-record';
import { ALL_GAMES, filterByLabels, filterGames, NO_LABEL_PICKS } from './filters';
import { defaultListNames } from './lists';
import { matchTally, matchupMatrix, tally, wilsonInterval } from './matchups';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

interface GameOptions {
  matchKey?: string;
  matchFormat?: string;
  startedAt?: number;
  gameNumber?: number;
  wentFirst?: boolean;
  won?: boolean;
  legend?: string;
  deckKey?: string;
  opponent?: string;
}

function game(gameKey: string, options: GameOptions = {}): GameRecord {
  const { startedAt = 0, gameNumber = 1, wentFirst = true, won = true } = options;
  return {
    gameKey,
    matchKey: options.matchKey ?? gameKey,
    matchFormat: options.matchFormat ?? 'bo1',
    startedAt,
    endedAt: startedAt + HOUR / 2,
    gameNumber,
    wentFirst,
    won,
    me: { legend: options.legend ?? 'L1', deckKey: options.deckKey ?? 'deck-a' },
    opponent: { legend: options.opponent ?? 'O1' },
  } as GameRecord;
}

describe('filterGames', () => {
  const now = 40 * DAY;
  const old = game('old', { startedAt: 0 });
  const lastWeek = game('last-week', { startedAt: now - 3 * DAY, wentFirst: false });
  const today = game('today', { startedAt: now - HOUR, gameNumber: 2, matchFormat: 'bo3' });
  const games = [old, lastWeek, today];

  it('keeps games from the period', () => {
    expect(filterGames(games, ALL_GAMES, now)).toEqual(games);
    expect(filterGames(games, { ...ALL_GAMES, period: { kind: 'week' } }, now)).toEqual([lastWeek, today]);
    expect(filterGames(games, { ...ALL_GAMES, period: { kind: 'latest-session' } }, now)).toEqual([today]);
  });

  it('keeps the games of a picked session', () => {
    const period = { kind: 'session', startedAt: lastWeek.startedAt } as const;
    expect(filterGames(games, { ...ALL_GAMES, period }, now)).toEqual([lastWeek]);
  });

  it('keeps whole local days of a date range', () => {
    const at = (time: string) => game(time, { startedAt: new Date(time).getTime() });
    const days = [at('2026-11-30T23:59'), at('2026-12-01T00:00'), at('2026-12-02T23:59'), at('2026-12-03T00:00')];
    const period = { kind: 'range', from: '2026-12-01', to: '2026-12-02' } as const;
    expect(filterGames(days, { ...ALL_GAMES, period }, now)).toEqual([days[1], days[2]]);
  });

  it('keeps Bo1 or Bo3 games', () => {
    expect(filterGames(games, { ...ALL_GAMES, format: 'bo3' }, now)).toEqual([today]);
    expect(filterGames(games, { ...ALL_GAMES, format: 'bo1' }, now)).toEqual([old, lastWeek]);
  });

  it('keeps first or post-board games, on the play or on the draw', () => {
    expect(filterGames(games, { ...ALL_GAMES, game: 'post-board' }, now)).toEqual([today]);
    expect(filterGames(games, { ...ALL_GAMES, game: 'first' }, now)).toEqual([old, lastWeek]);
    expect(filterGames(games, { ...ALL_GAMES, turnOrder: 'draw' }, now)).toEqual([lastWeek]);
  });
});

describe('matchTally', () => {
  it('counts a Bo3 once, won with more game wins, and leaves out a tied one', () => {
    const bo3 = (gameKey: string, matchKey: string, won: boolean) => game(gameKey, { matchKey, matchFormat: 'bo3', won });
    const records = [
      bo3('a1', 'a', true),
      bo3('a2', 'a', false),
      bo3('a3', 'a', true),
      bo3('b1', 'b', false),
      bo3('b2', 'b', false),
      bo3('c1', 'c', true),
      bo3('c2', 'c', false),
    ];
    expect(matchTally(records)).toEqual({ wins: 1, games: 2 });
  });

  it('counts each Bo1 game as a match, even in a shared room', () => {
    const records = [game('g1', { matchKey: 'room', won: true }), game('g2', { matchKey: 'room', won: false })];
    expect(matchTally(records)).toEqual({ wins: 1, games: 2 });
  });
});

describe('matchupMatrix', () => {
  it('groups games by row and column, most played first', () => {
    const games = [
      game('1', { legend: 'L1', opponent: 'O1' }),
      game('2', { legend: 'L2', opponent: 'O2', won: false }),
      game('3', { legend: 'L2', opponent: 'O2' }),
      game('4', { legend: 'L2', opponent: 'O1' }),
      game('5', { legend: 'L3', opponent: 'O2' }),
    ];
    const matrix = matchupMatrix(
      games,
      (record) => [record.me.legend!],
      (record) => record.opponent.legend!,
    );

    expect(matrix.rows).toEqual(['L2', 'L1', 'L3']);
    expect(matrix.columns).toEqual(['O2', 'O1']);
    expect(tally(matrix.games('L2', 'O2'))).toEqual({ wins: 1, games: 2 });
    expect(matrix.games('L1', 'O2')).toEqual([]);
  });

  it('counts a game in each of its rows', () => {
    const games = [game('1', { deckKey: 'a' }), game('2', { deckKey: 'b' })];
    const rows: Record<string, string[]> = { a: ['aggro', 'testing'], b: ['aggro'] };
    const matrix = matchupMatrix(
      games,
      (record) => rows[record.me.deckKey]!,
      (record) => record.opponent.legend!,
    );

    expect(matrix.rows).toEqual(['aggro', 'testing']);
    expect(matrix.games('aggro', 'O1')).toEqual(games);
    expect(matrix.games('testing', 'O1')).toEqual([games[0]]);
  });
});

describe('filterByLabels', () => {
  const games = [game('ranked-aggro'), game('ranked'), game('testing'), game('unlabelled')];
  const labels: Record<string, Partial<Record<string, string[]>>> = {
    'ranked-aggro': { match: ['ranked'], opponent: ['aggro'] },
    ranked: { match: ['ranked'] },
    testing: { match: ['testing'], opponent: ['control'] },
  };
  const labelsOf = (record: GameRecord, kind: string) => labels[record.gameKey]?.[kind] ?? [];

  it('keeps every game when no label is picked', () => {
    expect(filterByLabels(games, NO_LABEL_PICKS, labelsOf)).toEqual(games);
  });

  it('keeps games with any picked label of a kind, and every picked kind', () => {
    const [rankedAggro, ranked, testing] = games;
    const anyMatch = { ...NO_LABEL_PICKS, match: new Set(['ranked', 'testing']) };
    expect(filterByLabels(games, anyMatch, labelsOf)).toEqual([rankedAggro, ranked, testing]);
    expect(filterByLabels(games, { ...anyMatch, opponent: new Set(['aggro']) }, labelsOf)).toEqual([rankedAggro]);
  });
});

describe('defaultListNames', () => {
  it('numbers each legend list version in the order first played', () => {
    const names = defaultListNames(
      [
        game('3', { startedAt: 3, legend: 'L1', deckKey: 'c' }),
        game('1', { startedAt: 1, legend: 'L1', deckKey: 'a' }),
        game('2', { startedAt: 2, legend: 'L2', deckKey: 'b' }),
        game('4', { startedAt: 4, legend: 'L1', deckKey: 'a' }),
      ],
      (legend) => `Legend ${legend}`,
    );

    expect(names).toEqual(
      new Map([
        ['a', 'Legend L1 list 1'],
        ['b', 'Legend L2 list 1'],
        ['c', 'Legend L1 list 2'],
      ]),
    );
  });
});

describe('wilsonInterval', () => {
  it('matches hand-computed 95% intervals', () => {
    const [low, high] = wilsonInterval({ wins: 5, games: 10 });
    expect(low).toBeCloseTo(0.2366, 4);
    expect(high).toBeCloseTo(0.7634, 4);

    const [noWinsLow, noWinsHigh] = wilsonInterval({ wins: 0, games: 4 });
    expect(noWinsLow).toBeCloseTo(0, 4);
    expect(noWinsHigh).toBeCloseTo(0.4899, 4);
  });
});
