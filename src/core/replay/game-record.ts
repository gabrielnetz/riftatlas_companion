import { zoneCards, type DecklistEntry, type LivePlayer, type LiveSnapshot } from '../live/game-state';
import { cardTimeline, type CardInGame } from './card-timeline';

// A decoded replay. Each frame's state is the game state after that action, in
// the shape the match socket sends, with the fields below set by the end.
export interface Replay {
  replayId: string;
  viewerPlayerId: string;
  completedAt: number;
  frames: { sequence: number; actionType: string; state: ReplayState }[];
}

interface ReplayPlayer extends LivePlayer {
  selectedBattlefieldCardCode?: string;
  // The list as registered: sideboarding replaces only `deck`.
  registeredDeck?: { sections: Record<string, DecklistEntry[]> };
}

export interface ReplayState extends LiveSnapshot {
  players: ReplayPlayer[];
  // battlefield_pick, first_player_choice, sideboarding, mulligan or in_game.
  phase?: string;
  matchFormat: string;
  turnNumber: number;
  // Turns each player has started, by player id.
  playerTurnCounts?: Record<string, number>;
  firstPlayerId?: string;
  gameOutcome?: { winnerPlayerIds: string[]; reason: string };
  // When a match's first room opened. Each Bo3 game after the first is played in
  // a room of its own; replays from before RiftAtlas added this field lack it.
  seriesStartedAt?: number;
  // Bo3 games each player had won before this game, by player id; absent in game 1.
  winsByPlayerId?: Record<string, number>;
}

export interface PlayerSide {
  playerId: string;
  legend: string | null;
  battlefield: string | null;
  score: number;
}

// One finished game from the viewer's side, for the analytics.
export interface GameRecord {
  // The group-mate whose game it is, by user id; absent for the user's own games.
  player?: string;
  gameKey: string;
  // Shared by the games of one match.
  matchKey: string;
  roomCode: string;
  gameNumber: number;
  matchFormat: string;
  startedAt: number;
  endedAt: number;
  turns: number;
  wentFirst: boolean;
  won: boolean;
  // score or concession.
  endReason: string;
  me: PlayerSide & {
    // The list as registered, which deckKey names, and the deck played after sideboarding.
    registeredDeck: Record<string, DecklistEntry[]>;
    deck: Record<string, DecklistEntry[]>;
    deckKey: string;
    cards: CardInGame[];
  };
  // The deck comes from RiftAtlas's game history, unless the opponent keeps it private.
  opponent: PlayerSide & { deck?: Record<string, DecklistEntry[]> };
}

// What one replay says about its game. RiftAtlas moves a Bo3 to the next game's
// room before a game's outcome reaches its replay, so only a match's last game
// has one; settleMatches settles the others from the next game's win counts.
export interface ReplayGame extends Omit<GameRecord, 'won' | 'endReason'> {
  outcome: Pick<GameRecord, 'won' | 'endReason'> | null;
  seriesStartedAt: number;
  winsBefore: Record<string, number>;
}

// Bump when replayGame's output changes, so stored games are rebuilt.
export const GAME_RECORD_VERSION = 4;

// The winner's score in a game won on points.
const VICTORY_SCORE = 8;

const GAME_KEY = /^(\w+):(\d+):(\d+):(\d+)$/;

// The same cards in every section give the same key, so it names one version of a list.
export function deckKey(sections: Record<string, DecklistEntry[]>): string {
  return Object.keys(sections)
    .sort()
    .map((section) => {
      const cards = sections[section]!.map(({ cardCode, count }) => `${count}x${cardCode}`).sort();
      return `${section}:${cards.join(',')}`;
    })
    .join(' ');
}

function playerSide(player: ReplayPlayer): PlayerSide {
  const score = player.board.score;
  return {
    playerId: player.id,
    legend: zoneCards(player, 'legend')[0]?.cardCode ?? null,
    battlefield: player.selectedBattlefieldCardCode ?? null,
    score: typeof score === 'number' ? score : 0,
  };
}

// Null for a Bo1 game that ended without an outcome.
export function replayGame(replay: Replay): ReplayGame | null {
  const final = replay.frames.at(-1)?.state;
  if (!final || (!final.gameOutcome && final.matchFormat !== 'bo3')) return null;

  const keyParts = GAME_KEY.exec(replay.replayId);
  const me = final.players.find((player) => player.id === replay.viewerPlayerId);
  const opponent = final.players.find((player) => player.id !== replay.viewerPlayerId);
  if (!keyParts || !me?.deck || !opponent) throw new Error(`Replay ${replay.replayId} is not a game the viewer played`);
  const [roomCode, roomCreatedAt, gameNumber, gameStartedAt] = keyParts.slice(1) as [string, string, string, string];
  const registeredDeck = (me.registeredDeck ?? me.deck).sections;

  return {
    gameKey: replay.replayId,
    matchKey: `${roomCode}:${roomCreatedAt}`,
    roomCode,
    gameNumber: Number(gameNumber),
    matchFormat: final.matchFormat,
    startedAt: Number(gameStartedAt),
    endedAt: replay.completedAt,
    turns: final.turnNumber,
    wentFirst: final.firstPlayerId === me.id,
    outcome: final.gameOutcome ? { won: final.gameOutcome.winnerPlayerIds.includes(me.id), endReason: final.gameOutcome.reason } : null,
    seriesStartedAt: final.seriesStartedAt ?? Number(roomCreatedAt),
    winsBefore: final.winsByPlayerId ?? {},
    me: {
      ...playerSide(me),
      registeredDeck,
      deck: me.deck.sections,
      deckKey: deckKey(registeredDeck),
      cards: cardTimeline(replay),
    },
    opponent: playerSide(opponent),
  };
}

// One player's records, with each Bo3's games under the matchKey of its first
// stored game. A game without an outcome takes it from the next game, and is
// left out while that game is not stored.
export function settleMatches(games: ReplayGame[]): GameRecord[] {
  const gamesBySeries = Map.groupBy(games, (game) => game.seriesStartedAt);
  return games.flatMap((game) => {
    const series = gamesBySeries.get(game.seriesStartedAt)!;
    const next = series.find((other) => other.gameNumber === game.gameNumber + 1);
    const result = game.outcome ?? (next && game.matchFormat === 'bo3' ? resultFromNextGame(game, next) : null);
    if (!result) return [];
    const first = series.reduce((earliest, other) => (other.gameNumber < earliest.gameNumber ? other : earliest));
    const { outcome, seriesStartedAt, winsBefore, ...record } = game;
    return [{ ...record, ...result, matchKey: first.matchKey }];
  });
}

// The winner's win count is one higher in the next game. A game won below the
// victory score was conceded.
function resultFromNextGame(game: ReplayGame, next: ReplayGame): Pick<GameRecord, 'won' | 'endReason'> {
  const myWins = (side: ReplayGame) => side.winsBefore[game.me.playerId] ?? 0;
  const won = myWins(next) > myWins(game);
  const winnerScore = (won ? game.me : game.opponent).score;
  return { won, endReason: winnerScore >= VICTORY_SCORE ? 'score' : 'concession' };
}
