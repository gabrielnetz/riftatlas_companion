import Dexie, { type EntityTable, type Table } from 'dexie';
import type { Card } from '@/src/core/cards/catalog';
import type { TournamentList } from '@/src/core/decks/riftools';
import type { Group, GroupMate } from '@/src/core/sharing/group-mates';
import type { GameNote } from '@/src/core/notes/note';
import type { EncodedReplay } from '@/src/core/replay/decode';
import type { ReplayGame } from '@/src/core/replay/game-record';

export interface StoredReplay {
  gameKey: string;
  capturedAt: number;
  replay: EncodedReplay;
}

// Holds a single row: the catalog read from RiftAtlas's current script chunk.
export interface StoredCardCatalog {
  sourceUrl: string;
  loadedAt: number;
  cards: Card[];
}

export interface StoredGameRecord {
  gameKey: string;
  version: number;
  // Null for a Bo1 game that ended without an outcome.
  record: ReplayGame | null;
}

// The opponent's decklist from RiftAtlas's game history, as text; null when
// they keep it private.
export interface StoredOpponentDeck {
  gameKey: string;
  decklist: string | null;
}

// The tournament lists picked for a legend from RiftTools, by the legend's name.
export interface StoredTournamentLists {
  legend: string;
  fetchedAt: number;
  // The set and ban window the lists were played in; null when the legend has none.
  setWindow: string | null;
  lists: TournamentList[];
}

// A group-mate's replay, and the record read from it, by their user id and game key.
export interface MemberReplay {
  uploader: string;
  gameKey: string;
  capturedAt: number;
  replay: EncodedReplay;
}

export interface MemberGameRecord extends StoredGameRecord {
  uploader: string;
}

// A name the player gave a list version.
export interface DeckLabel {
  deckKey: string;
  name: string;
}

// Labels the player gave a list version, by deck key, or a match or the
// opponent's deck in it, by match key. Labels group similar versions and filter games.
export interface Labels {
  key: string;
  labels: string[];
}

export const db = new Dexie('riftbound-companion') as Dexie & {
  replays: EntityTable<StoredReplay, 'gameKey'>;
  notes: EntityTable<GameNote, 'id'>;
  cardCatalog: EntityTable<StoredCardCatalog, 'sourceUrl'>;
  gameRecords: EntityTable<StoredGameRecord, 'gameKey'>;
  listNames: EntityTable<DeckLabel, 'deckKey'>;
  listLabels: EntityTable<Labels, 'key'>;
  matchLabels: EntityTable<Labels, 'key'>;
  opponentLabels: EntityTable<Labels, 'key'>;
  opponentDecks: EntityTable<StoredOpponentDeck, 'gameKey'>;
  tournamentLists: EntityTable<StoredTournamentLists, 'legend'>;
  memberReplays: Table<MemberReplay, [string, string]>;
  memberRecords: Table<MemberGameRecord, [string, string]>;
  // Replaced on each download from the user's groups.
  groupMates: EntityTable<GroupMate, 'userId'>;
  groups: EntityTable<Group, 'id'>;
  // Games the user deleted, so their replays are not captured again and are
  // deleted from the server.
  deletedReplays: EntityTable<{ gameKey: string }, 'gameKey'>;
};

db.version(6).stores({
  replays: 'gameKey, capturedAt',
  notes: '++id, roomCode, createdAt',
  cardCatalog: 'sourceUrl',
  gameRecords: 'gameKey',
  listNames: 'deckKey',
  listTags: 'deckKey',
});

// A list had a single tag before: it becomes its first label.
db.version(7)
  .stores({ listTags: null, listLabels: 'key', matchLabels: 'key', opponentLabels: 'key' })
  .upgrade(async (transaction) => {
    const tags = await transaction.table<DeckLabel>('listTags').toArray();
    await transaction.table<Labels>('listLabels').bulkPut(tags.map(({ deckKey, name }) => ({ key: deckKey, labels: [name] })));
  });

db.version(8).stores({ opponentDecks: 'gameKey' });

db.version(9).stores({ tournamentLists: 'legend' });

db.version(10).stores({
  memberReplays: '[uploader+gameKey], uploader',
  memberRecords: '[uploader+gameKey], uploader',
  groupMates: 'userId',
  groups: 'id',
});

db.version(11).stores({ deletedReplays: 'gameKey' });
