import type { EncodedReplay } from '@/src/core/replay/decode';
import { db } from './db';
import { saveToDownloads } from './downloads';

// Matches the file name RiftAtlas gives its own replay downloads.
function replayFileName(gameKey: string): string {
  return `riftatlas-replay-${gameKey.replaceAll(':', '-')}.json`;
}

// Deleted games count as stored, so RiftAtlas's history does not bring them back.
export async function missingGameKeys(gameKeys: string[]): Promise<string[]> {
  const [replays, deleted] = await Promise.all([
    db.replays.where('gameKey').anyOf(gameKeys).primaryKeys(),
    db.deletedReplays.where('gameKey').anyOf(gameKeys).primaryKeys(),
  ]);
  const stored = new Set([...replays, ...deleted]);
  return gameKeys.filter((gameKey) => !stored.has(gameKey));
}

// Games with a stored replay whose opponent decklist has not been fetched yet.
export async function missingOpponentDecks(gameKeys: string[]): Promise<string[]> {
  const [replays, decks] = await Promise.all([
    db.replays.where('gameKey').anyOf(gameKeys).primaryKeys(),
    db.opponentDecks.where('gameKey').anyOf(gameKeys).primaryKeys(),
  ]);
  const fetched = new Set(decks);
  return replays.filter((gameKey) => !fetched.has(gameKey));
}

export async function saveReplay(gameKey: string, replay: EncodedReplay): Promise<void> {
  if (await db.replays.get(gameKey)) return;
  await db.replays.add({ gameKey, capturedAt: Date.now(), replay });
  await saveToDownloads(`riftbound-companion/${replayFileName(gameKey)}`, JSON.stringify(replay));
}

// Notes of the games stay, and so do the files saved to Downloads.
export async function deleteReplays(gameKeys: string[]): Promise<void> {
  await db.transaction('rw', [db.replays, db.gameRecords, db.opponentDecks, db.deletedReplays], async () => {
    await db.replays.bulkDelete(gameKeys);
    await db.gameRecords.bulkDelete(gameKeys);
    await db.opponentDecks.bulkDelete(gameKeys);
    await db.deletedReplays.bulkPut(gameKeys.map((gameKey) => ({ gameKey })));
  });
}
