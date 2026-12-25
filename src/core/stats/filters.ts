import type { GameRecord } from '../replay/game-record';
import { groupSessions } from './sessions';

const DAY_MS = 24 * 60 * 60 * 1000;

export type Period =
  | { kind: 'all' | 'latest-session' | 'week' | 'month' }
  // A session, by the start of its first game.
  | { kind: 'session'; startedAt: number }
  // Whole days in local time, as a date input gives them, such as "2026-12-01".
  | { kind: 'range'; from: string; to: string };

export interface GameFilters {
  period: Period;
  format: 'all' | 'bo1' | 'bo3';
  // Post-board games are game 2 or later of a match.
  game: 'all' | 'first' | 'post-board';
  turnOrder: 'all' | 'play' | 'draw';
}

export const ALL_GAMES: GameFilters = { period: { kind: 'all' }, format: 'all', game: 'all', turnOrder: 'all' };

function dayStart(day: string, daysLater = 0): number {
  const date = new Date(`${day}T00:00`);
  date.setDate(date.getDate() + daysLater);
  return date.getTime();
}

function inPeriod(records: GameRecord[], period: Period, now: number): (record: GameRecord) => boolean {
  switch (period.kind) {
    case 'all':
      return () => true;
    case 'week':
      return (record) => record.startedAt >= now - 7 * DAY_MS;
    case 'month':
      return (record) => record.startedAt >= now - 30 * DAY_MS;
    case 'latest-session':
    case 'session': {
      const sessions = groupSessions(records);
      const session =
        period.kind === 'session'
          ? sessions.find((games) => games[0]!.startedAt === period.startedAt)
          : sessions.at(-1);
      const games = new Set(session);
      return (record) => games.has(record);
    }
    case 'range': {
      const from = dayStart(period.from);
      const to = dayStart(period.to, 1);
      return (record) => record.startedAt >= from && record.startedAt < to;
    }
  }
}

export function filterGames(records: GameRecord[], filters: GameFilters, now: number): GameRecord[] {
  const isInPeriod = inPeriod(records, filters.period, now);
  return records.filter(
    (record) =>
      isInPeriod(record) &&
      (filters.format === 'all' || record.matchFormat === filters.format) &&
      (filters.game === 'all' || (record.gameNumber === 1) === (filters.game === 'first')) &&
      (filters.turnOrder === 'all' || record.wentFirst === (filters.turnOrder === 'play')),
  );
}

// Labels the player gave each game's list, its match, and the opponent's deck in it.
export type LabelKind = 'list' | 'opponent' | 'match';
export type LabelPicks = Record<LabelKind, ReadonlySet<string>>;

export const NO_LABEL_PICKS: LabelPicks = { list: new Set(), opponent: new Set(), match: new Set() };

// For each kind with labels picked, a game stays when it has any of them.
export function filterByLabels(
  records: GameRecord[],
  picks: LabelPicks,
  labelsOf: (record: GameRecord, kind: LabelKind) => string[],
): GameRecord[] {
  const pickedKinds = (Object.keys(picks) as LabelKind[]).filter((kind) => picks[kind].size > 0);
  return records.filter((record) =>
    pickedKinds.every((kind) => labelsOf(record, kind).some((label) => picks[kind].has(label))),
  );
}
