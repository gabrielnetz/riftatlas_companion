import type { GameRecord } from '../replay/game-record';
import { groupSessions } from './sessions';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface GameFilters {
  period: 'all' | 'latest-session' | 'week' | 'month';
  // Post-board games are game 2 or later of a match.
  game: 'all' | 'first' | 'post-board';
  turnOrder: 'all' | 'play' | 'draw';
}

export const ALL_GAMES: GameFilters = { period: 'all', game: 'all', turnOrder: 'all' };

function periodStart(records: GameRecord[], period: GameFilters['period'], now: number): number {
  if (period === 'latest-session') return groupSessions(records).at(-1)?.[0]?.startedAt ?? 0;
  if (period === 'week') return now - 7 * DAY_MS;
  if (period === 'month') return now - 30 * DAY_MS;
  return 0;
}

export function filterGames(records: GameRecord[], filters: GameFilters, now: number): GameRecord[] {
  const since = periodStart(records, filters.period, now);
  return records.filter(
    (record) =>
      record.startedAt >= since &&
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
