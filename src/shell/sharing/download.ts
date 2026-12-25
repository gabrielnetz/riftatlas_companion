import type { GroupMate } from '@/src/core/sharing/group-mates';
import { unpackReplay } from '@/src/core/sharing/replay-transfer';
import type { LabelKind } from '@/src/core/stats/filters';
import { db } from '@/src/shell/storage/db';
import { displayNames, myGroups } from './groups';
import { dataOf, REPLAYS_PER_REQUEST, supabase, uploadedRows, type Row } from './supabase';

// Replays never change once uploaded, so only those not downloaded yet are fetched,
// and those their uploader deleted are dropped.
async function downloadReplays(mateIds: string[]): Promise<void> {
  const memberKey = ([uploader, gameKey]: [string, string]) => `${uploader} ${gameKey}`;
  const downloadedKeys = await db.memberReplays.toCollection().primaryKeys();
  const downloaded = new Set(downloadedKeys.map(memberKey));
  const uploaded = (await uploadedRows('replays', ['uploader', 'game_key'], mateIds, ['uploader', 'game_key'])).map(
    (row): [string, string] => [String(row.uploader), String(row.game_key)],
  );
  const uploadedKeys = new Set(uploaded.map(memberKey));
  const deletedKeys = downloadedKeys.filter((key) => !uploadedKeys.has(memberKey(key)));
  await db.transaction('rw', [db.memberReplays, db.memberRecords], async () => {
    await db.memberReplays.bulkDelete(deletedKeys);
    await db.memberRecords.bulkDelete(deletedKeys);
  });
  const missingByMate = new Map<string, string[]>();
  for (const [uploader, gameKey] of uploaded) {
    if (!downloaded.has(memberKey([uploader, gameKey]))) missingByMate.set(uploader, [...(missingByMate.get(uploader) ?? []), gameKey]);
  }
  for (const [uploader, gameKeys] of missingByMate) {
    for (let start = 0; start < gameKeys.length; start += REPLAYS_PER_REQUEST) {
      const rows = dataOf(
        await supabase
          .from('replays')
          .select<string, Row>('game_key, captured_at, replay')
          .eq('uploader', uploader)
          .in('game_key', gameKeys.slice(start, start + REPLAYS_PER_REQUEST)),
      );
      await db.memberReplays.bulkPut(
        await Promise.all(
          rows.map(async (row) => ({
            uploader,
            gameKey: String(row.game_key),
            capturedAt: Number(row.captured_at),
            replay: await unpackReplay(String(row.replay)),
          })),
        ),
      );
    }
  }
}

// Notes, decks, list names and labels are small, so they are read whole each time.
async function readGroupMates(mateIds: string[]): Promise<GroupMate[]> {
  const [names, notes, decks, listNames, labels] = await Promise.all([
    displayNames(),
    uploadedRows(
      'notes',
      ['uploader', 'created_at', 'room_code', 'phase', 'turn_number', 'sequence', 'label', 'text'],
      mateIds,
      ['uploader', 'created_at'],
    ),
    uploadedRows('opponent_decks', ['uploader', 'game_key', 'decklist'], mateIds, ['uploader', 'game_key']),
    uploadedRows('list_names', ['uploader', 'deck_key', 'name'], mateIds, ['uploader', 'deck_key']),
    uploadedRows('labels', ['uploader', 'kind', 'key', 'labels'], mateIds, ['uploader', 'kind', 'key']),
  ]);
  const of = (rows: Row[], userId: string) => rows.filter((row) => row.uploader === userId);
  return mateIds.map((userId) => ({
    userId,
    name: names.get(userId) ?? 'Unnamed',
    notes: of(notes, userId).map((row) => ({
      roomCode: row.room_code as string | null,
      phase: row.phase as string | null,
      turnNumber: row.turn_number as number | null,
      sequence: row.sequence as number | null,
      label: row.label as string | null,
      text: String(row.text),
      createdAt: Number(row.created_at),
    })),
    opponentDecks: of(decks, userId).map((row) => ({ gameKey: String(row.game_key), decklist: row.decklist as string | null })),
    listNames: of(listNames, userId).map((row) => ({ deckKey: String(row.deck_key), name: String(row.name) })),
    labels: of(labels, userId).map((row) => ({ kind: row.kind as LabelKind, key: String(row.key), labels: row.labels as string[] })),
  }));
}

// Copies what the user's group-mates share, and drops the data of anyone no
// longer in a group with them. Does nothing when signed out.
export async function downloadGroupData(): Promise<void> {
  const { data } = await supabase.auth.getSession();
  const myUserId = data.session?.user.id;
  if (!myUserId) return;
  const groups = (await myGroups()).map(({ id, name, memberIds }) => ({ id, name, memberIds }));
  const mateIds = [...new Set(groups.flatMap(({ memberIds }) => memberIds))].filter((userId) => userId !== myUserId);
  const mates = mateIds.length ? await readGroupMates(mateIds) : [];
  if (mateIds.length) await downloadReplays(mateIds);
  await db.transaction('rw', [db.groups, db.groupMates, db.memberReplays, db.memberRecords], async () => {
    await db.groups.clear();
    await db.groups.bulkPut(groups);
    await db.groupMates.clear();
    await db.groupMates.bulkPut(mates);
    await db.memberReplays.where('uploader').noneOf(mateIds).delete();
    await db.memberRecords.where('uploader').noneOf(mateIds).delete();
  });
}
