import { mirrorChanges } from '@/src/core/sharing/mirror';
import { packReplay } from '@/src/core/sharing/replay-transfer';
import { db } from '@/src/shell/storage/db';
import { dataOf, REPLAYS_PER_REQUEST, supabase, uploadedRows, type Row } from './supabase';

const ROWS_PER_REQUEST = 500;

// For rows that never change once taken: sends those the server lacks, a batch a
// request, and deletes those of games the user deleted.
async function uploadMissing<Key extends string | number>(
  table: string,
  keyColumn: string,
  userId: string,
  localKeys: Key[],
  rowsOf: (keys: Key[]) => Promise<Row[]>,
  batchSize: number,
  deletedKeys: string[] = [],
): Promise<void> {
  const uploaded = new Set((await uploadedRows(table, [keyColumn], [userId], [keyColumn])).map((row) => String(row[keyColumn])));
  const uploadedButDeleted = deletedKeys.filter((key) => uploaded.has(key));
  if (uploadedButDeleted.length) {
    dataOf(await supabase.from(table).delete().eq('uploader', userId).in(keyColumn, uploadedButDeleted));
  }
  const missing = localKeys.filter((key) => !uploaded.has(String(key)));
  for (let start = 0; start < missing.length; start += batchSize) {
    dataOf(await supabase.from(table).insert(await rowsOf(missing.slice(start, start + batchSize))));
  }
}

// For rows that can change or go: makes the server's copy match the local rows.
async function mirror(table: string, keyColumns: string[], columns: string[], userId: string, local: Row[]): Promise<void> {
  const server = await uploadedRows(table, columns, [userId], keyColumns);
  const { upserts, deletions } = mirrorChanges(local, server, (row) => JSON.stringify(keyColumns.map((column) => row[column])));
  if (upserts.length) {
    dataOf(await supabase.from(table).upsert(upserts, { onConflict: ['uploader', ...keyColumns].join(',') }));
  }
  for (const row of deletions) {
    let query = supabase.from(table).delete().eq('uploader', userId);
    for (const column of keyColumns) query = query.eq(column, row[column]);
    dataOf(await query);
  }
}

async function uploadReplays(userId: string): Promise<void> {
  const gameKeys = await db.replays.toCollection().primaryKeys();
  await uploadMissing('replays', 'game_key', userId, gameKeys, async (keys) =>
    Promise.all(
      (await db.replays.bulkGet(keys)).map(async (stored) => ({
        game_key: stored!.gameKey,
        captured_at: stored!.capturedAt,
        replay: await packReplay(stored!.replay),
      })),
    ),
    REPLAYS_PER_REQUEST,
    await db.deletedReplays.toCollection().primaryKeys(),
  );
}

async function uploadOpponentDecks(userId: string): Promise<void> {
  const decks = new Map((await db.opponentDecks.toArray()).map((deck) => [deck.gameKey, deck.decklist]));
  await uploadMissing('opponent_decks', 'game_key', userId, [...decks.keys()], async (keys) =>
    keys.map((gameKey) => ({ game_key: gameKey, decklist: decks.get(gameKey) })),
    ROWS_PER_REQUEST,
    await db.deletedReplays.toCollection().primaryKeys(),
  );
}

// Notes taken in the same millisecond share a key on the server, so only the first is sent.
async function uploadNotes(userId: string): Promise<void> {
  const notes = new Map((await db.notes.reverse().toArray()).map((note) => [note.createdAt, note]));
  await uploadMissing('notes', 'created_at', userId, [...notes.keys()], async (keys) =>
    keys.map((createdAt) => {
      const note = notes.get(createdAt)!;
      return {
        created_at: note.createdAt,
        room_code: note.roomCode,
        phase: note.phase,
        turn_number: note.turnNumber,
        sequence: note.sequence,
        label: note.label,
        text: note.text,
      };
    }),
    ROWS_PER_REQUEST,
  );
}

async function mirrorListNames(userId: string): Promise<void> {
  const names = (await db.listNames.toArray()).map(({ deckKey, name }) => ({ deck_key: deckKey, name }));
  await mirror('list_names', ['deck_key'], ['deck_key', 'name'], userId, names);
}

async function mirrorLabels(userId: string): Promise<void> {
  const tables = { list: db.listLabels, match: db.matchLabels, opponent: db.opponentLabels };
  const labels = await Promise.all(
    Object.entries(tables).map(async ([kind, table]) =>
      (await table.toArray()).map(({ key, labels }) => ({ kind, key, labels })),
    ),
  );
  await mirror('labels', ['kind', 'key'], ['kind', 'key', 'labels'], userId, labels.flat());
}

async function uploadOnce(): Promise<void> {
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user.id;
  if (!userId) return;
  await uploadReplays(userId);
  await uploadOpponentDecks(userId);
  await uploadNotes(userId);
  await mirrorListNames(userId);
  await mirrorLabels(userId);
}

let uploading = false;
let requestedWhileUploading = false;

// Sends what the signed-in user's groups lack of this browser's data. One upload
// runs at a time; a request during it runs once more after it.
export async function uploadChanges(): Promise<void> {
  if (uploading) {
    requestedWhileUploading = true;
    return;
  }
  uploading = true;
  try {
    do {
      requestedWhileUploading = false;
      await uploadOnce();
    } while (requestedWhileUploading);
  } finally {
    uploading = false;
  }
}
