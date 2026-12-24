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

// Bump when gameRecord's output changes, so stored records are rebuilt.
export const GAME_RECORD_VERSION = 3;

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

// Null for a game that ended without an outcome.
export function gameRecord(replay: Replay): GameRecord | null {
  const final = replay.frames.at(-1)?.state;
  if (!final?.gameOutcome) return null;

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
    won: final.gameOutcome.winnerPlayerIds.includes(me.id),
    endReason: final.gameOutcome.reason,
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
