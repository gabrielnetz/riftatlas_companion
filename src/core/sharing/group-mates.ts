import type { GameNote } from '../notes/note';
import type { GameRecord } from '../replay/game-record';
import type { LabelKind } from '../stats/filters';

// What a group-mate shares besides replays, as downloaded.
export interface GroupMate {
  userId: string;
  name: string;
  notes: GameNote[];
  opponentDecks: { gameKey: string; decklist: string | null }[];
  listNames: { deckKey: string; name: string }[];
  labels: { kind: LabelKind; key: string; labels: string[] }[];
}

export interface Group {
  id: string;
  name: string;
  memberIds: string[];
}

// A group-mate's games, matches, lists and rooms are keyed with their user id in
// front, so none shares a key with the user's or another member's, even a game
// two members played against each other.
export const memberKey = (userId: string, key: string) => `${userId}/${key}`;

// Undoes memberKey for a game key; null for the user's own games, whose keys have no slash.
export function splitMemberGameKey(gameKey: string): { userId: string; gameKey: string } | null {
  const slash = gameKey.indexOf('/');
  return slash < 0 ? null : { userId: gameKey.slice(0, slash), gameKey: gameKey.slice(slash + 1) };
}

export function memberRecord(userId: string, record: GameRecord): GameRecord {
  return {
    ...record,
    player: userId,
    gameKey: memberKey(userId, record.gameKey),
    matchKey: memberKey(userId, record.matchKey),
    roomCode: memberKey(userId, record.roomCode),
    me: { ...record.me, deckKey: memberKey(userId, record.me.deckKey) },
  };
}

export interface GroupMateData {
  notes: GameNote[];
  listNames: Map<string, string>;
  labels: Record<LabelKind, Map<string, string[]>>;
}

// Group-mates' notes, list names and labels, keyed as memberRecord keys their games.
// Notes taken outside a game stay with their author.
export function groupMateData(mates: GroupMate[]): GroupMateData {
  const data: GroupMateData = { notes: [], listNames: new Map(), labels: { list: new Map(), opponent: new Map(), match: new Map() } };
  for (const { userId, notes, listNames, labels } of mates) {
    for (const note of notes) {
      if (note.roomCode) data.notes.push({ ...note, roomCode: memberKey(userId, note.roomCode) });
    }
    for (const { deckKey, name } of listNames) data.listNames.set(memberKey(userId, deckKey), name);
    for (const { kind, key, labels: keyLabels } of labels) data.labels[kind].set(memberKey(userId, key), keyLabels);
  }
  return data;
}
