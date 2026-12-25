import type { GameRecord } from '../replay/game-record';

export interface Tally {
  wins: number;
  // Matches, in a match tally.
  games: number;
}

export function tally(records: GameRecord[]): Tally {
  return { wins: records.filter((record) => record.won).length, games: records.length };
}

export type WinRateBy = 'match' | 'game';

// A Bo1 game is a match of its own, even when a room hosts several.
export const matchOf = (record: GameRecord) => (record.matchFormat === 'bo3' ? record.matchKey : record.gameKey);

// A match is won with more game wins than losses. A tied one, unfinished or
// split by the filters, is left out.
export function matchTally(records: GameRecord[]): Tally {
  const winMargins = new Map<string, number>();
  for (const record of records) {
    const match = matchOf(record);
    winMargins.set(match, (winMargins.get(match) ?? 0) + (record.won ? 1 : -1));
  }
  const decided = [...winMargins.values()].filter((margin) => margin !== 0);
  return { wins: decided.filter((margin) => margin > 0).length, games: decided.length };
}

export function tallyBy(by: WinRateBy, records: GameRecord[]): Tally {
  return by === 'match' ? matchTally(records) : tally(records);
}

const Z_95 = 1.96;

// The 95% Wilson score interval of a win rate, which stays sensible for the few
// games of one list version or matchup.
export function wilsonInterval({ wins, games }: Tally): [low: number, high: number] {
  const rate = wins / games;
  const spread = (Z_95 * Z_95) / games;
  const center = (rate + spread / 2) / (1 + spread);
  const halfWidth = (Z_95 / (1 + spread)) * Math.sqrt((rate * (1 - rate)) / games + spread / (4 * games));
  return [center - halfWidth, center + halfWidth];
}

export interface MatchupMatrix {
  // Most played first.
  rows: string[];
  columns: string[];
  games: (row: string, column: string) => GameRecord[];
}

function byMostGames(counts: Map<string, number>): string[] {
  return [...counts].sort(([, a], [, b]) => b - a).map(([key]) => key);
}

// Rows are the player's side (lists, labels or a legend), columns the
// opponent's. A game counts once in each of its rows.
export function matchupMatrix(
  records: GameRecord[],
  rowsOf: (record: GameRecord) => string[],
  columnOf: (record: GameRecord) => string,
): MatchupMatrix {
  const cells = new Map<string, Map<string, GameRecord[]>>();
  const rowCounts = new Map<string, number>();
  const columnCounts = new Map<string, number>();
  for (const record of records) {
    const column = columnOf(record);
    for (const row of rowsOf(record)) {
      const rowCells = cells.get(row) ?? new Map<string, GameRecord[]>();
      rowCells.set(column, [...(rowCells.get(column) ?? []), record]);
      cells.set(row, rowCells);
      rowCounts.set(row, (rowCounts.get(row) ?? 0) + 1);
    }
    columnCounts.set(column, (columnCounts.get(column) ?? 0) + 1);
  }
  return {
    rows: byMostGames(rowCounts),
    columns: byMostGames(columnCounts),
    games: (row, column) => cells.get(row)?.get(column) ?? [],
  };
}
