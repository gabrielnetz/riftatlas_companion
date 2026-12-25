import type { CardInGame } from '../replay/card-timeline';
import type { GameRecord } from '../replay/game-record';
import { tally, type Tally } from './matchups';

// Turns played are bucketed 1, 2, 3, 4 and 5 or later; plays before the first
// own turn count as turn 1.
export const TURN_BUCKETS = 5;
// The mulligan puts back at most two cards.
const MAX_MULLIGANED = 2;

// How one main deck card did, over the games whose list had it. Tallies count games.
export interface CardStats {
  cardCode: string;
  games: number;
  // In the kept opening hand, mulligan replacements included.
  openingHand: Tally;
  // Drawn after the mulligan.
  drawn: Tally;
  // In hand at any point: opening hand or drawn.
  inHand: Tally;
  // A copy was played.
  played: Tally;
  // Neither dealt nor ever in hand.
  notSeen: Tally;
  // Dealt, and the games it was then kept or mulliganed.
  dealt: number;
  kept: Tally;
  mulliganed: Tally;
  twoOrMoreInHand: Tally;
  // By the turn a copy was first played, see TURN_BUCKETS.
  byTurnPlayed: Tally[];
  // Over the copies that reached the hand: null when none did.
  averageTurnPlayed: number | null;
  averageTurnsHeld: number | null;
  unplayedShare: number | null;
}

const average = (values: number[]) => (values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null);
const isHeld = (copy: CardInGame) => copy.inHandFrom !== null;

function statsOf(cardCode: string, games: GameRecord[]): CardStats {
  const perGame = games.map((game) => ({ game, copies: game.me.cards.filter((copy) => copy.cardCode === cardCode) }));
  const gamesWhere = (keep: (copies: CardInGame[]) => boolean) =>
    tally(perGame.filter(({ copies }) => keep(copies)).map(({ game }) => game));

  const held = perGame.flatMap(({ copies }) => copies.filter(isHeld));
  const played = held.filter((copy) => copy.playedOn !== null);
  const byTurnPlayed = Array.from({ length: TURN_BUCKETS }, (_, bucket) =>
    gamesWhere((copies) => {
      const firstPlay = Math.min(...copies.flatMap(({ playedOn }) => (playedOn === null ? [] : [playedOn])));
      return Number.isFinite(firstPlay) && Math.min(Math.max(firstPlay, 1), TURN_BUCKETS) === bucket + 1;
    }),
  );

  return {
    cardCode,
    games: games.length,
    openingHand: gamesWhere((copies) => copies.some((copy) => copy.inHandFrom === 0)),
    drawn: gamesWhere((copies) => copies.some((copy) => (copy.inHandFrom ?? 0) > 0)),
    inHand: gamesWhere((copies) => copies.some(isHeld)),
    played: gamesWhere((copies) => copies.some((copy) => copy.playedOn !== null)),
    notSeen: gamesWhere((copies) => !copies.some((copy) => copy.dealt || isHeld(copy))),
    dealt: gamesWhere((copies) => copies.some((copy) => copy.dealt)).games,
    kept: gamesWhere((copies) => copies.some((copy) => copy.dealt && !copy.mulliganed)),
    mulliganed: gamesWhere((copies) => copies.some((copy) => copy.mulliganed)),
    twoOrMoreInHand: gamesWhere((copies) => copies.filter(isHeld).length >= 2),
    byTurnPlayed,
    averageTurnPlayed: average(played.map((copy) => copy.playedOn!)),
    // Opening hand cards wait from turn 1.
    averageTurnsHeld: average(played.map((copy) => Math.max(copy.playedOn! - Math.max(copy.inHandFrom!, 1), 0))),
    unplayedShare: held.length ? (held.length - played.length) / held.length : null,
  };
}

// Stats for every main deck card of the games' lists.
export function cardStats(records: GameRecord[]): CardStats[] {
  const listHas = (record: GameRecord, cardCode: string) => record.me.deck.mainDeck?.some((entry) => entry.cardCode === cardCode);
  const cardCodes = new Set(records.flatMap((record) => record.me.deck.mainDeck?.map(({ cardCode }) => cardCode) ?? []));
  return [...cardCodes].map((cardCode) => statsOf(cardCode, records.filter((record) => listHas(record, cardCode))));
}

// Games by how many cards were mulliganed: none, one or two.
export function mulliganTallies(records: GameRecord[]): Tally[] {
  const mulliganedIn = (record: GameRecord) => record.me.cards.filter((copy) => copy.mulliganed).length;
  return Array.from({ length: MAX_MULLIGANED + 1 }, (_, count) => tally(records.filter((record) => mulliganedIn(record) === count)));
}
