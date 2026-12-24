// The live match state as RiftAtlas's server sends it: one authoritative
// snapshot, then patch commits. Only the fields the companion reads are typed.

export interface LiveCard {
  id: string;
  isPlaceholder: boolean;
  name: string;
  cardCode?: string;
  // mainDeck, champion, legend, rune or token.
  source?: string;
  ownerPlayerId?: string;
  [field: string]: unknown;
}

export interface DecklistEntry {
  cardCode: string;
  name: string;
  count: number;
}

export interface LivePlayer {
  id: string;
  // Only the viewing player's own entry carries their decklist.
  // Sections: legend, champion, mainDeck, battlefields, runes and sideboard.
  deck?: { sections: { mainDeck: DecklistEntry[]; [section: string]: DecklistEntry[] } };
  // Zones (deck, hand, base, trash, ...) are card arrays; the rest are scalars.
  board: Record<string, unknown>;
  [field: string]: unknown;
}

export interface LiveSnapshot {
  players: LivePlayer[];
  chainEntries: LiveChainEntry[];
  [field: string]: unknown;
}

export interface LiveChainEntry {
  id: string;
  card?: LiveCard;
  // The card on the board or in hand it was played from.
  sourceCardId?: string;
  [field: string]: unknown;
}

export interface LiveLogEntry {
  id: string;
  [field: string]: unknown;
}

export interface LiveGame {
  sequence: number;
  snapshot: LiveSnapshot;
  gameplayLog: LiveLogEntry[];
}

type Fields = Record<string, unknown>;
interface ZoneRef {
  playerId: string;
  zone: string;
}

export type PatchOperation =
  | { op: 'set_room_fields'; fields: Fields }
  | { op: 'unset_room_fields'; fields: string[] }
  | { op: 'set_player_fields'; playerId: string; fields: Fields }
  | { op: 'unset_player_fields'; playerId: string; fields: string[] }
  | { op: 'set_board_fields'; playerId: string; fields: Fields }
  | { op: 'unset_board_fields'; playerId: string; fields: string[] }
  | { op: 'zone_insert'; playerId: string; zone: string; index: number; cards: LiveCard[] }
  | { op: 'zone_remove'; playerId: string; zone: string; cardIds: string[] }
  | { op: 'zone_move'; cardId: string; from: ZoneRef; to: ZoneRef & { index: number }; card?: LiveCard }
  // Every card of the zone, in its new order.
  | { op: 'zone_reorder'; playerId: string; zone: string; cardIds: string[] }
  | { op: 'zone_replace'; playerId: string; zone: string; cards: LiveCard[] }
  | { op: 'patch_card_fields'; playerId: string; zone: string; cardId: string; fields: Fields }
  | { op: 'unset_card_fields'; playerId: string; zone: string; cardId: string; fields: string[] }
  | { op: 'chain_insert'; index: number; entries: LiveChainEntry[] }
  | { op: 'chain_replace'; entries: LiveChainEntry[] }
  | { op: 'chain_remove'; entryIds: string[] }
  | { op: 'log_insert'; index: number; entries: LiveLogEntry[] }
  | { op: 'log_remove'; entryIds: string[] }
  | { op: 'log_replace'; entries: LiveLogEntry[] }
  // The match session and the action clock, which the live game doesn't keep.
  | { op: 'set_session_fields' | 'unset_session_fields' | 'set_action_clock' | 'clear_action_clock' };

export interface SnapshotMessage {
  type: 'authoritative_snapshot';
  sequence: number;
  snapshot: LiveSnapshot;
  gameplayLog: LiveLogEntry[];
}

export interface PatchCommitMessage {
  type: 'authoritative_patch_commit';
  baseSequence: number;
  sequence: number;
  action: { type: string };
  patch: { operations: PatchOperation[] };
}

export function gameFromSnapshot(message: SnapshotMessage): LiveGame {
  return { sequence: message.sequence, snapshot: message.snapshot, gameplayLog: message.gameplayLog };
}

function findPlayer(game: LiveGame, playerId: string): LivePlayer {
  const player = game.snapshot.players.find((candidate) => candidate.id === playerId);
  if (!player) throw new Error(`Unknown player ${playerId}`);
  return player;
}

export function zoneCards(player: LivePlayer, zone: string): LiveCard[] {
  const cards = player.board[zone];
  return Array.isArray(cards) ? (cards as LiveCard[]) : [];
}

// Both players see each other's legend from the start of the game.
export function opponentLegendName(snapshot: LiveSnapshot, playerId: string): string | null {
  const opponent = snapshot.players.find((player) => player.id !== playerId);
  const legend = opponent && zoneCards(opponent, 'legend')[0];
  return legend && !legend.isPlaceholder ? legend.name : null;
}

// The server logs each player's sideboarding choice: "<name> locked in
// sideboarding." after changing their deck, "<name> skipped sideboarding."
// after keeping it, or a request to skip it or its acceptance.
const SIDEBOARDING_CHOICE = /(locked in|skipped|skip) sideboarding\.$/;

// Whether the opponent's latest sideboarding choice changed their deck; null
// once the log, which keeps only the newest 100 entries, no longer shows one.
export function opponentChangedDeck(log: LiveLogEntry[], playerId: string): boolean | null {
  const choice = log.find(
    (entry) =>
      entry.authorPlayerId !== undefined &&
      entry.authorPlayerId !== playerId &&
      SIDEBOARDING_CHOICE.test(String(entry.text)),
  );
  return choice ? String(choice.text).endsWith('locked in sideboarding.') : null;
}

function mutableZone(game: LiveGame, { playerId, zone }: ZoneRef): LiveCard[] {
  const player = findPlayer(game, playerId);
  if (!Array.isArray(player.board[zone])) player.board[zone] = [];
  return player.board[zone] as LiveCard[];
}

function findCard(game: LiveGame, ref: ZoneRef, cardId: string): LiveCard {
  const card = mutableZone(game, ref).find((candidate) => candidate.id === cardId);
  if (!card) throw new Error(`Card ${cardId} is not in ${ref.playerId} ${ref.zone}`);
  return card;
}

function removeById<T extends { id: string }>(items: T[], ids: string[]) {
  const removed = new Set(ids);
  for (let index = items.length - 1; index >= 0; index--) {
    if (removed.has(items[index]!.id)) items.splice(index, 1);
  }
}

function unsetFields(target: Fields, fields: string[]) {
  for (const field of fields) delete target[field];
}

function applyOperation(game: LiveGame, operation: PatchOperation): void {
  switch (operation.op) {
    case 'set_room_fields':
      Object.assign(game.snapshot, operation.fields);
      break;
    case 'unset_room_fields':
      unsetFields(game.snapshot, operation.fields);
      break;
    case 'set_player_fields':
      Object.assign(findPlayer(game, operation.playerId), operation.fields);
      break;
    case 'unset_player_fields':
      unsetFields(findPlayer(game, operation.playerId), operation.fields);
      break;
    case 'set_board_fields':
      Object.assign(findPlayer(game, operation.playerId).board, operation.fields);
      break;
    case 'unset_board_fields':
      unsetFields(findPlayer(game, operation.playerId).board, operation.fields);
      break;
    case 'zone_insert':
      mutableZone(game, operation).splice(operation.index, 0, ...operation.cards);
      break;
    case 'zone_remove':
      removeById(mutableZone(game, operation), operation.cardIds);
      break;
    case 'zone_move': {
      const card = operation.card ?? findCard(game, operation.from, operation.cardId);
      removeById(mutableZone(game, operation.from), [operation.cardId]);
      mutableZone(game, operation.to).splice(operation.to.index, 0, card);
      break;
    }
    case 'zone_reorder': {
      const zone = mutableZone(game, operation);
      const reordered = operation.cardIds.map((cardId) => findCard(game, operation, cardId));
      if (reordered.length !== zone.length) {
        throw new Error(`Reorder of ${operation.playerId} ${operation.zone} gives ${reordered.length} of its ${zone.length} cards`);
      }
      zone.splice(0, zone.length, ...reordered);
      break;
    }
    case 'zone_replace':
      findPlayer(game, operation.playerId).board[operation.zone] = operation.cards;
      break;
    case 'patch_card_fields':
      Object.assign(findCard(game, operation, operation.cardId), operation.fields);
      break;
    case 'unset_card_fields':
      unsetFields(findCard(game, operation, operation.cardId), operation.fields);
      break;
    case 'chain_insert':
      game.snapshot.chainEntries.splice(operation.index, 0, ...operation.entries);
      break;
    case 'chain_replace':
      game.snapshot.chainEntries = operation.entries;
      break;
    case 'chain_remove':
      removeById(game.snapshot.chainEntries, operation.entryIds);
      break;
    case 'log_insert':
      game.gameplayLog.splice(operation.index, 0, ...operation.entries);
      break;
    case 'log_remove':
      removeById(game.gameplayLog, operation.entryIds);
      break;
    case 'log_replace':
      game.gameplayLog = operation.entries;
      break;
    case 'set_session_fields':
    case 'unset_session_fields':
    case 'set_action_clock':
    case 'clear_action_clock':
      break;
    default:
      throw new Error(`Unknown patch operation ${(operation as { op: string }).op}`);
  }
}

// Applies a commit in place. Throws when a commit was missed or the patch
// doesn't fit the state; the game is then stale until the next snapshot.
export function applyCommit(game: LiveGame, commit: PatchCommitMessage): void {
  if (commit.baseSequence !== game.sequence) {
    throw new Error(`Commit ${commit.sequence} builds on ${commit.baseSequence}, but the state is at ${game.sequence}`);
  }
  for (const operation of commit.patch.operations) applyOperation(game, operation);
  game.sequence = commit.sequence;
}
